import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Field, FormHeader } from "@/components/form-field";
import { LoadState } from "@/components/load-state";
import { ScreenHeader } from "@/components/screen-header";
import { SkillPicker } from "@/components/skill-picker";
import { useAuth } from "@/lib/auth";
import {
  fetchListing,
  LISTING_DAYS,
  LISTING_KINDS,
  listingKeys,
  listingUrl,
  MAX_LISTING_BODY,
  MAX_LISTING_PLACE,
  MAX_LISTING_TITLE,
  MAX_LISTING_URL,
  MIN_LISTING_BODY,
  MIN_LISTING_TITLE,
  saveListing,
} from "@/lib/listings";
import { fetchMessagesOpen, messageKeys } from "@/lib/messages";
import { addSkill } from "@/lib/skills";
import { useGoBack } from "@/lib/use-go-back";
import { useUnsavedForm } from "@/lib/use-unsaved";
import type { ListingKind, ListingRow } from "@/types/db";

// /edit-listing/new yeni ilan, /edit-listing/<id> var olanı düzenler
export default function EditListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const isNew = id === "new";

  const listing = useQuery({
    queryKey: [...listingKeys.detail(id), "form"],
    enabled: !isNew,
    staleTime: 0,
    gcTime: 0,
    queryFn: () => fetchListing(id),
  });

  if (isNew) return <ListingForm listing={null} />;
  if (listing.isFetchedAfterMount && listing.data && listing.data.author_id === user?.id) {
    return <ListingForm listing={listing.data} />;
  }
  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <ScreenHeader title="İlan" />
      <LoadState
        fill
        isLoading={!listing.isFetchedAfterMount}
        error={listing.error}
        errorText="İlan yüklenemedi."
        emptyText="Bu ilan düzenlenemiyor."
        onRetry={() => listing.refetch()}
      />
    </SafeAreaView>
  );
}

function ListingForm({ listing }: { listing: ListingRow | null }) {
  const goBack = useGoBack();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [kind, setKind] = useState<ListingKind | null>(listing?.kind ?? null);
  const [title, setTitle] = useState(listing?.title ?? "");
  const [body, setBody] = useState(listing?.body ?? "");
  const [place, setPlace] = useState(listing?.place ?? "");
  const [skills, setSkills] = useState(listing?.skills ?? []);
  const [skillText, setSkillText] = useState("");
  const [link, setLink] = useState(listing?.url ?? "");
  const url = listingUrl(link);

  const leaveFreely = useUnsavedForm(kind, title, body, place, skills, skillText, link);

  const messagesOpen = useQuery({ queryKey: messageKeys.open, queryFn: fetchMessagesOpen });

  const save = useMutation({
    mutationFn: () =>
      saveListing(listing?.id ?? null, {
        kind: kind!,
        title,
        body,
        place,
        skills: addSkill(skills, skillText),
        url: url!,
      }),
    onSuccess: (id) => {
      queryClient.invalidateQueries({ queryKey: listingKeys.all });
      leaveFreely();
      if (listing) goBack();
      else router.replace({ pathname: "/listing/[id]", params: { id } });
    },
  });

  const canSave =
    kind !== null &&
    title.trim().length >= MIN_LISTING_TITLE &&
    body.trim().length >= MIN_LISTING_BODY &&
    url !== null &&
    !save.isPending;

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <FormHeader
          onCancel={goBack}
          onSave={() => save.mutate()}
          canSave={canSave}
          isSaving={save.isPending}
          saveLabel={listing ? "Kaydet" : "Yayınla"}
        />
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-5 px-4 py-6"
          keyboardShouldPersistTaps="handled"
        >
          <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
            {LISTING_KINDS.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => setKind(item.id)}
                className={`rounded-full border px-4 py-2.5 ${
                  item.id === kind
                    ? "border-blue-600 bg-blue-600"
                    : "border-zinc-800 active:bg-zinc-900"
                }`}
                accessibilityRole="radio"
                accessibilityState={{ checked: item.id === kind }}
              >
                <Text className={`text-sm ${item.id === kind ? "text-white" : "text-zinc-300"}`}>
                  {item.title}
                </Text>
              </Pressable>
            ))}
          </View>

          <Field
            label="Başlık"
            placeholder="Örn. Mobil uygulama için stajyer"
            value={title}
            onChangeText={setTitle}
            maxLength={MAX_LISTING_TITLE}
          />
          <Field
            label="Açıklama"
            placeholder="Ne arıyorsun, süre ve koşullar ne?"
            multiline
            textAlignVertical="top"
            value={body}
            onChangeText={setBody}
            maxLength={MAX_LISTING_BODY}
          >
            {body.trim() && body.trim().length < MIN_LISTING_BODY ? (
              <Text className="mt-2 text-sm text-zinc-400">
                {`En az ${MIN_LISTING_BODY} karakter yaz.`}
              </Text>
            ) : null}
          </Field>
          <Field
            label="Yer (isteğe bağlı)"
            placeholder="Örn. İstanbul ya da uzaktan"
            value={place}
            onChangeText={setPlace}
            maxLength={MAX_LISTING_PLACE}
          />
          <SkillPicker
            skills={skills}
            onChange={setSkills}
            text={skillText}
            onChangeText={setSkillText}
          />
          <Field
            label="Bağlantı (isteğe bağlı)"
            placeholder="Başvuru sayfası ya da portfolyo"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            value={link}
            onChangeText={setLink}
            maxLength={MAX_LISTING_URL}
          >
            {url === null ? (
              <Text className="mt-2 text-sm text-red-400">Bu bir web adresine benzemiyor.</Text>
            ) : null}
          </Field>

          <Text className="text-sm leading-5 text-zinc-500">
            {messagesOpen.data === false
              ? "Özel mesajların kapalı, ilana kimse mesajla yanıt veremez. Hesap ayarları'ndan açabilir ya da bir bağlantı ekleyebilirsin."
              : `Bütün üyeler görür ve ilan açıkken sana mesaj yazabilir. ${LISTING_DAYS} gün sonra kendiliğinden kapanır.`}
          </Text>
          {save.error ? (
            <Text className="text-sm text-red-400">{save.error.message}</Text>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
