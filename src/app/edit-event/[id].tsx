import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Field, FormHeader } from "@/components/form-field";
import { LoadState } from "@/components/load-state";
import { ScreenHeader } from "@/components/screen-header";
import { useAuth } from "@/lib/auth";
import { confirmDelete } from "@/lib/confirm";
import { parseEventDate, toDateField, toTimeField } from "@/lib/event-date";
import {
  eventKeys,
  fetchEvent,
  fetchEventCode,
  fetchManagedCommunities,
} from "@/lib/events";
import { emptyPhotoTrash } from "@/lib/photos";
import { postKeys } from "@/lib/posts";
import { supabase } from "@/lib/supabase";
import { useGoBack } from "@/lib/use-go-back";
import { useUnsavedForm } from "@/lib/use-unsaved";
import type { Community, EventRow } from "@/types/db";

// Sınırlar supabase/006_communities_events.sql içindeki kontrollerle aynı
const MAX_TITLE = 120;
const MAX_VENUE = 200;
const MAX_DESCRIPTION = 4000;
const MIN_CODE = 6;
const MAX_CODE = 40;

type Loaded = {
  communities: Community[];
  event: EventRow | null;
  code: string | null;
};

// /edit-event/new yeni etkinlik açar, /edit-event/<id> var olanı düzenler
export default function EditEventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const eventId = id === "new" ? null : id;

  const loaded = useQuery({
    queryKey: [...eventKeys.code(id), "form"],
    enabled: Boolean(user),
    staleTime: 0,
    gcTime: 0,
    queryFn: async (): Promise<Loaded> => {
      const [communities, event, code] = await Promise.all([
        fetchManagedCommunities(user!.id),
        eventId ? fetchEvent(eventId) : null,
        eventId ? fetchEventCode(eventId) : null,
      ]);
      return { communities, event, code };
    },
  });

  const data = loaded.isFetchedAfterMount ? loaded.data : undefined;
  const allowed = data && (eventId ? data.event?.can_manage : data.communities.length > 0);

  if (!data || !allowed) {
    return (
      <SafeAreaView className="flex-1 bg-zinc-950">
        <ScreenHeader title="Etkinlik" />
        <LoadState
          fill
          isLoading={!loaded.isFetchedAfterMount}
          error={loaded.error}
          errorText="Etkinlik yüklenemedi."
          emptyText="Etkinlikleri yalnızca topluluğun organizatörleri düzenleyebilir."
          onRetry={() => loaded.refetch()}
        />
      </SafeAreaView>
    );
  }

  return <EventForm {...data} />;
}

function EventForm({ communities, event, code: savedCode }: Loaded) {
  const router = useRouter();
  const goBack = useGoBack();
  const queryClient = useQueryClient();
  const startsAt = event ? new Date(event.starts_at) : null;

  const [communityId, setCommunityId] = useState(
    event?.community_id ?? communities[0].id
  );
  const [title, setTitle] = useState(event?.title ?? "");
  const [date, setDate] = useState(startsAt ? toDateField(startsAt) : "");
  const [time, setTime] = useState(startsAt ? toTimeField(startsAt) : "");
  const [venue, setVenue] = useState(event?.venue ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [code, setCode] = useState(savedCode ?? "");

  const leaveFreely = useUnsavedForm(communityId, title, date, time, venue, description, code);

  const parsedDate = parseEventDate(date, time);
  const dateInvalid = date.trim() !== "" && time.trim() !== "" && !parsedDate;
  const codeInvalid = code.trim() !== "" && code.trim().length < MIN_CODE;

  const save = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("save_event", {
        p_event_id: event?.id ?? null,
        p_community_id: communityId,
        p_title: title.trim(),
        p_description: description.trim() || null,
        p_venue: venue.trim() || null,
        p_starts_at: parsedDate!.toISOString(),
        p_code: code.trim() || null,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (savedId) => {
      queryClient.invalidateQueries({ queryKey: eventKeys.all });
      queryClient.invalidateQueries({ queryKey: postKeys.all });
      leaveFreely();
      if (event) goBack();
      else router.replace({ pathname: "/event/[id]", params: { id: savedId } });
    },
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("events").delete().eq("id", event!.id);
      if (error) throw error;
    },
    onSuccess: () => {
      emptyPhotoTrash().catch(() => {});
      queryClient.removeQueries({ queryKey: postKeys.event(event!.id) });
      queryClient.invalidateQueries({ queryKey: eventKeys.all });
      queryClient.invalidateQueries({ queryKey: postKeys.all });
      leaveFreely();
      router.dismissTo("/events");
    },
  });

  const canSave =
    title.trim().length >= 3 && parsedDate !== null && !codeInvalid && !save.isPending;

  return (
    <SafeAreaView className="flex-1 bg-zinc-950">
      <KeyboardAvoidingView
        behavior="padding"
        className="flex-1"
      >
        <FormHeader
          onCancel={goBack}
          onSave={() => save.mutate()}
          canSave={canSave}
          isSaving={save.isPending}
        />

        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-5 px-4 py-6"
          keyboardShouldPersistTaps="handled"
        >
          {/* Tek topluluk varken seçim göstermeye gerek yok */}
          {!event && communities.length > 1 ? (
            <View>
              <Text className="mb-2 text-sm text-zinc-400">Topluluk</Text>
              <View className="flex-row flex-wrap gap-2">
                {communities.map((community) => (
                  <Pressable
                    key={community.id}
                    onPress={() => setCommunityId(community.id)}
                    className={`rounded-lg border px-3 py-2 ${
                      community.id === communityId ? "border-blue-500" : "border-zinc-800"
                    }`}
                    accessibilityRole="button"
                  >
                    <Text className="text-sm text-zinc-300">{community.name}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          <Field
            label="Etkinlik adı"
            value={title}
            onChangeText={setTitle}
            maxLength={MAX_TITLE}
          />

          <View>
            <View className="flex-row gap-3">
              <View className="flex-1">
                <Field
                  label="Tarih"
                  placeholder="GG.AA.YYYY"
                  keyboardType="numbers-and-punctuation"
                  value={date}
                  onChangeText={setDate}
                />
              </View>
              <View className="flex-1">
                <Field
                  label="Saat"
                  placeholder="SS:DD"
                  keyboardType="numbers-and-punctuation"
                  value={time}
                  onChangeText={setTime}
                />
              </View>
            </View>
            {dateInvalid ? (
              <Text className="mt-2 text-sm text-red-400">
                Tarihi 05.03.2027, saati 13:00 gibi yaz.
              </Text>
            ) : null}
            {startsAt && parsedDate && parsedDate.getTime() !== startsAt.getTime() ? (
              <Text className="mt-2 text-sm text-zinc-400">
                Programdaki oturumların saati kendiliğinden değişmez, onları ayrıca düzenle.
              </Text>
            ) : null}
          </View>

          <Field label="Yer" value={venue} onChangeText={setVenue} maxLength={MAX_VENUE} />

          <Field
            label="Açıklama"
            value={description}
            onChangeText={setDescription}
            maxLength={MAX_DESCRIPTION}
            multiline
            textAlignVertical="top"
          />

          <View>
            <Field
              label="Etkinlik kodu"
              placeholder="Boş bırakırsan herkes katılır"
              autoCapitalize="characters"
              autoCorrect={false}
              value={code}
              onChangeText={setCode}
              maxLength={MAX_CODE}
            />
            <Text
              className={`mt-2 text-xs ${codeInvalid ? "text-red-400" : "text-zinc-500"}`}
            >
              {codeInvalid
                ? `Kod en az ${MIN_CODE} karakter olmalı.`
                : "Kodu etkinlikte paylaş, yalnızca orada olanlar katılsın. Katılanlar birbirine özel mesaj yazabilir."}
            </Text>
          </View>

          {save.error || remove.error ? (
            <Text className="text-sm text-red-400">
              {save.error ? "Etkinlik kaydedilemedi." : "Etkinlik silinemedi."} Tekrar dene.
            </Text>
          ) : null}

          {event ? (
            <Pressable
              onPress={() =>
                confirmDelete("Etkinlik, programı ve sohbetteki bütün gönderiler silinsin mi?", () =>
                  remove.mutate()
                )
              }
              disabled={remove.isPending}
              className="items-center rounded-xl border border-zinc-800 py-3.5 active:bg-zinc-900"
              accessibilityRole="button"
            >
              <Text className="font-medium text-red-400">Etkinliği sil</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
