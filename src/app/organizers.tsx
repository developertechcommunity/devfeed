import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { KeyboardAvoidingView, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { LoadState } from "@/components/load-state";
import { ScreenHeader } from "@/components/screen-header";
import { SearchField } from "@/components/search-field";
import { RowButton, UserRow } from "@/components/user-row";
import { useAuth } from "@/lib/auth";
import { confirmAction } from "@/lib/confirm";
import { eventKeys, fetchManagedCommunities } from "@/lib/events";
import { fetchOrganizers, organizerKeys, setOrganizer } from "@/lib/organizers";
import { profileKeys, searchProfiles } from "@/lib/profiles";
import { useDebounced } from "@/lib/use-debounced";
import type { Community } from "@/types/db";

const MIN_QUERY = 2;

export default function OrganizersScreen() {
  const { user } = useAuth();
  const managed = useQuery({
    queryKey: eventKeys.communities,
    enabled: Boolean(user),
    queryFn: () => fetchManagedCommunities(user!.id),
    // Az önce organizatör yapılan kişi eski, boş listeyi görmesin
    staleTime: 0,
  });

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <ScreenHeader title="Organizatörler" />
      {managed.data?.length ? (
        <KeyboardAvoidingView
          behavior="padding"
          className="flex-1"
        >
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="pb-10">
            {managed.data.map((community) => (
              <Team key={community.id} community={community} />
            ))}
          </ScrollView>
        </KeyboardAvoidingView>
      ) : (
        <LoadState
          fill
          isLoading={managed.isFetching}
          error={managed.error}
          errorText="Liste yüklenemedi."
          emptyText="Bu sayfayı yalnızca organizatörler görür."
          onRetry={() => managed.refetch()}
        />
      )}
    </SafeAreaView>
  );
}

function Team({ community }: { community: Community }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const search = useDebounced(text.trim().replace(/^@/, ""));

  const team = useQuery({
    queryKey: organizerKeys.team(community.id),
    queryFn: () => fetchOrganizers(community.id),
    staleTime: 0,
  });
  const owner = team.data?.find((item) => item.is_owner);
  const isOwner = owner !== undefined && owner.id === user?.id;

  const found = useQuery({
    queryKey: profileKeys.search(search),
    enabled: isOwner && search.length >= MIN_QUERY,
    queryFn: () => searchProfiles(search),
  });
  const candidates = found.data?.filter(
    (item) => !team.data?.some((member) => member.id === item.id)
  );

  const change = useMutation({
    mutationFn: ({ userId, on }: { userId: string; on: boolean }) =>
      setOrganizer(community.id, userId, on),
    onSuccess: () => {
      setText("");
      return queryClient.invalidateQueries({ queryKey: organizerKeys.team(community.id) });
    },
  });

  if (!team.data) {
    return (
      <LoadState
        isLoading={team.isLoading}
        error={team.error}
        errorText="Liste yüklenemedi."
        emptyText=""
        onRetry={() => team.refetch()}
      />
    );
  }

  return (
    <View>
      <Text className="px-4 pt-5 text-lg font-bold text-white" accessibilityRole="header">
        {community.name}
      </Text>
      <Text className="mb-2 mt-1 px-4 text-sm leading-5 text-zinc-400">
        Organizatörler etkinlik ekler, duyuru yapar, katılımcı çıkarır ve şikâyetlere bakar.
        {isOwner
          ? " Yalnızca sen organizatör ekleyip çıkarabilirsin."
          : ` Ekleyip çıkarmayı ${owner?.display_name ?? owner?.username ?? "topluluk sorumlusu"} yapar.`}
      </Text>

      {team.data.map((item) => {
        const name = item.display_name ?? item.username;
        return (
          <UserRow
            key={item.id}
            user={item}
            tag={item.is_owner ? "Topluluk sorumlusu" : undefined}
            action={
              isOwner && !item.is_owner ? (
                <RowButton
                  title="Çıkar"
                  label={`${name} artık organizatör olmasın`}
                  danger
                  disabled={change.isPending}
                  onPress={() =>
                    confirmAction(`${name} artık organizatör olmasın mı?`, "Çıkar", () =>
                      change.mutate({ userId: item.id, on: false })
                    )
                  }
                />
              ) : undefined
            }
          />
        );
      })}

      {change.error ? (
        <Text className="px-4 pt-3 text-sm text-red-400">{change.error.message}</Text>
      ) : null}

      {isOwner ? (
        <View className="mt-6">
          <Text className="px-4 text-base font-semibold text-white">Organizatör ekle</Text>
          <SearchField placeholder="Üyelerde ara" value={text} onChangeText={setText} />
          {search.length < MIN_QUERY ? null : candidates?.length ? (
            candidates.map((item) => {
              const name = item.display_name ?? item.username;
              return (
                <UserRow
                  key={item.id}
                  user={item}
                  action={
                    <RowButton
                      title="Ekle"
                      label={`${name} organizatör olsun`}
                      disabled={change.isPending}
                      onPress={() =>
                        confirmAction(
                          `${name} organizatör olsun mu? Etkinlikleri düzenleyebilir, katılımcı çıkarabilir ve şikâyetleri görebilir.`,
                          "Ekle",
                          () => change.mutate({ userId: item.id, on: true })
                        )
                      }
                    />
                  }
                />
              );
            })
          ) : (
            <LoadState
              isLoading={found.isLoading}
              error={found.error}
              errorText="Arama yapılamadı."
              emptyText="Bu aramaya uyan üye yok."
              onRetry={() => found.refetch()}
            />
          )}
        </View>
      ) : null}
    </View>
  );
}
