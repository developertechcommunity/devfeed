import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { LoadState } from "@/components/load-state";
import { ReportButton } from "@/components/report-button";
import { ScreenHeader } from "@/components/screen-header";
import { UserRow } from "@/components/user-row";
import { useAuth } from "@/lib/auth";
import { confirmDelete } from "@/lib/confirm";
import {
  daysLeft,
  deleteListing,
  fetchListing,
  LISTING_DAYS,
  listingKeys,
  listingTag,
  setListingOpen,
  urlHost,
} from "@/lib/listings";
import { fetchConversation, messageKeys, statusText } from "@/lib/messages";
import { longDate } from "@/lib/time";
import { useGoBack } from "@/lib/use-go-back";
import type { ListingRow } from "@/types/db";

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const listing = useQuery({
    queryKey: listingKeys.detail(id),
    queryFn: () => fetchListing(id),
  });
  const data = listing.data;
  const isMine = data?.author_id === user?.id;

  return (
    <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
      <ScreenHeader title="İlan">
        {data && !isMine ? (
          <ReportButton
            kind="listing"
            targetId={id}
            userId={data.author_id}
            name={data.display_name ?? data.username}
          />
        ) : null}
      </ScreenHeader>
      {data ? (
        <ScrollView contentContainerClassName="pb-10">
          <Details listing={data} />
          {isMine ? <OwnerActions listing={data} /> : <Contact listing={data} />}
        </ScrollView>
      ) : (
        <LoadState
          fill
          isLoading={listing.isLoading}
          error={listing.error}
          errorText="İlan yüklenemedi."
          emptyText="Bu ilan kapandı ya da artık yok."
          onRetry={() => listing.refetch()}
        />
      )}
    </SafeAreaView>
  );
}

function Details({ listing }: { listing: ListingRow }) {
  const { kind, title, place, skills, body, url, created_at, edited_at } = listing;

  return (
    <>
      <View className="px-4 pb-5 pt-5">
        <Text className="text-sm font-semibold text-blue-400">{listingTag(kind)}</Text>
        <Text className="mt-1 text-2xl font-bold text-white" accessibilityRole="header">
          {title}
        </Text>
        <Text className="mt-1 text-sm text-zinc-500">
          {[place, longDate(created_at), edited_at ? "düzenlendi" : null].filter(Boolean).join(" · ")}
        </Text>
        {skills.length ? (
          <View className="mt-3 flex-row flex-wrap gap-2">
            {skills.map((skill) => (
              <Text
                key={skill}
                className="rounded-full border border-zinc-800 px-3 py-1 text-sm text-zinc-300"
              >
                {skill}
              </Text>
            ))}
          </View>
        ) : null}
        <Text className="mt-4 text-[15px] leading-6 text-zinc-200" selectable>
          {body}
        </Text>
        {url ? (
          <Pressable
            onPress={() => Linking.openURL(url).catch(() => {})}
            className="mt-4 flex-row items-center gap-2 self-start rounded-xl border border-zinc-800 px-4 py-2.5 active:bg-zinc-900"
            accessibilityRole="link"
          >
            <Ionicons name="open-outline" size={16} color="#60a5fa" />
            <Text className="shrink font-medium text-white" numberOfLines={1}>
              {urlHost(url)}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View className="border-t border-zinc-900">
        <UserRow user={{ ...listing, id: listing.author_id, skills: undefined }} />
      </View>
    </>
  );
}

function Contact({ listing }: { listing: ListingRow }) {
  const router = useRouter();
  const { author_id, title } = listing;
  const name = listing.display_name ?? listing.username;
  const conversation = useQuery({
    queryKey: messageKeys.status(author_id),
    queryFn: () => fetchConversation(author_id),
    staleTime: 0,
  });
  const status = conversation.data?.status;

  return (
    <View className="px-4 pt-5">
      {status && status !== "ok" ? (
        <Text className="text-center text-sm leading-5 text-zinc-400">
          {statusText(status, name)}
        </Text>
      ) : (
        <Pressable
          onPress={() =>
            router.push({ pathname: "/messages/[id]", params: { id: author_id, about: title } })
          }
          className="items-center rounded-xl bg-blue-600 py-3.5 active:bg-blue-700"
          accessibilityRole="button"
        >
          <Text className="font-semibold text-white">Mesaj yaz</Text>
        </Pressable>
      )}
      <Text className="mt-4 text-center text-xs leading-5 text-zinc-500">
        İlanları üyeler verir, organizatörler önceden incelemez. Para isteyen ya da şüpheli ilanı
        üstteki üç noktadan şikâyet et.
      </Text>
    </View>
  );
}

function OwnerActions({ listing }: { listing: ListingRow }) {
  const router = useRouter();
  const goBack = useGoBack();
  const queryClient = useQueryClient();
  const { id, is_open, open_until } = listing;

  const setOpen = useMutation({
    mutationFn: (open: boolean) => setListingOpen(id, open),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: listingKeys.all }),
  });
  const remove = useMutation({
    mutationFn: () => deleteListing(id),
    onSuccess: () => {
      goBack();
      queryClient.removeQueries({ queryKey: listingKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: listingKeys.all });
    },
  });
  const isPending = setOpen.isPending || remove.isPending;
  const error = setOpen.error ?? remove.error;

  return (
    <View className="gap-3 px-4 pt-5">
      <Text className="text-sm leading-5 text-zinc-400">
        {is_open
          ? `İlanın açık, ${daysLeft(open_until)} gün sonra kendiliğinden kapanır. Açıkken bütün üyeler sana mesaj yazabilir.`
          : "İlanın kapalı, senden başka kimse görmüyor."}
      </Text>
      <Action
        title={is_open ? `Süreyi ${LISTING_DAYS} güne uzat` : "Yeniden aç"}
        disabled={isPending}
        onPress={() => setOpen.mutate(true)}
      />
      {is_open ? (
        <Action title="İlanı kapat" disabled={isPending} onPress={() => setOpen.mutate(false)} />
      ) : null}
      <Action
        title="Düzenle"
        disabled={isPending}
        onPress={() => router.push({ pathname: "/edit-listing/[id]", params: { id } })}
      />
      <Action
        title="İlanı sil"
        danger
        disabled={isPending}
        onPress={() => confirmDelete("İlan silinsin mi?", () => remove.mutate())}
      />
      {error ? <Text className="text-sm text-red-400">{error.message}</Text> : null}
    </View>
  );
}

function Action({
  title,
  danger = false,
  disabled,
  onPress,
}: {
  title: string;
  danger?: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className="items-center rounded-xl border border-zinc-800 py-3.5 active:bg-zinc-900"
      accessibilityRole="button"
    >
      <Text className={`font-medium ${danger ? "text-red-400" : "text-white"}`}>{title}</Text>
    </Pressable>
  );
}
