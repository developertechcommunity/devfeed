import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Field, FormHeader } from "@/components/form-field";
import { LoadState } from "@/components/load-state";
import { ScreenHeader } from "@/components/screen-header";
import { SpeakerPicker } from "@/components/speaker-picker";
import { confirmDelete } from "@/lib/confirm";
import { parseEventDate, toDateField, toTimeField } from "@/lib/event-date";
import { eventKeys, fetchEvent } from "@/lib/events";
import {
  deleteSession,
  fetchSession,
  MAX_SESSION_DESCRIPTION,
  MAX_SESSION_TITLE,
  programKeys,
  saveSession,
} from "@/lib/program";
import { useGoBack } from "@/lib/use-go-back";
import { useUnsavedForm } from "@/lib/use-unsaved";
import type { EventRow, SessionRow, SpeakerInput } from "@/types/db";

const LONGEST_NIGHT = 12 * 60 * 60 * 1000;

type Loaded = { event: EventRow | null; session: SessionRow | null };

// /edit-session/new?eventId=... yeni oturum açar, /edit-session/<id> var olanı düzenler
export default function EditSessionScreen() {
  const { id, eventId } = useLocalSearchParams<{ id: string; eventId?: string }>();

  const loaded = useQuery({
    queryKey: [...programKeys.session(id), "form", eventId],
    staleTime: 0,
    gcTime: 0,
    queryFn: async (): Promise<Loaded> => {
      const session = id === "new" ? null : await fetchSession(id);
      const event = session?.event_id ?? (id === "new" ? eventId : undefined);
      return { session, event: event ? await fetchEvent(event) : null };
    },
  });

  if (!loaded.isFetchedAfterMount || !loaded.data?.event?.can_manage) {
    return (
      <SafeAreaView className="flex-1 bg-zinc-950">
        <ScreenHeader title="Oturum" />
        <LoadState
          fill
          isLoading={!loaded.isFetchedAfterMount}
          error={loaded.error}
          errorText="Oturum yüklenemedi."
          emptyText="Programı yalnızca topluluğun organizatörleri düzenleyebilir."
          onRetry={() => loaded.refetch()}
        />
      </SafeAreaView>
    );
  }

  return <SessionForm event={loaded.data.event} session={loaded.data.session} />;
}

function SessionForm({ event, session }: { event: EventRow; session: SessionRow | null }) {
  const router = useRouter();
  const goBack = useGoBack();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState(session?.title ?? "");
  const [description, setDescription] = useState(session?.description ?? "");
  const [date, setDate] = useState(toDateField(new Date(session?.starts_at ?? event.starts_at)));
  const [start, setStart] = useState(session ? toTimeField(new Date(session.starts_at)) : "");
  const [end, setEnd] = useState(session?.ends_at ? toTimeField(new Date(session.ends_at)) : "");
  const [speakers, setSpeakers] = useState<SpeakerInput[]>(
    session?.speakers.map(({ user_id, name }) => ({ user_id, name })) ?? []
  );

  const [speakerText, setSpeakerText] = useState("");

  const leaveFreely = useUnsavedForm(title, description, date, start, end, speakers, speakerText);

  const startsAt = parseEventDate(date, start);
  let endsAt = end.trim() ? parseEventDate(date, end) : null;
  if (startsAt && endsAt && endsAt < startsAt) {
    // 23:00 - 00:30 gibi: bitiş ertesi günde. Fark büyükse saat yanlış yazılmıştır.
    const nextDay = new Date(endsAt);
    nextDay.setDate(nextDay.getDate() + 1);
    if (nextDay.getTime() - startsAt.getTime() <= LONGEST_NIGHT) endsAt = nextDay;
  }
  const isTimeInvalid = Boolean(date.trim() && start.trim() && !startsAt) || (end.trim() !== "" && !endsAt);
  const isEndEarly = startsAt !== null && endsAt !== null && endsAt <= startsAt;

  const save = useMutation({
    mutationFn: () =>
      saveSession({
        sessionId: session?.id ?? null,
        eventId: event.id,
        title,
        description,
        startsAt: startsAt!,
        endsAt,
        speakers,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: programKeys.all });
      // Üye olan konuşmacı etkinliğe de katılmış sayılıyor
      queryClient.invalidateQueries({ queryKey: eventKeys.all });
      leaveFreely();
      goBack();
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteSession(session!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: programKeys.all });
      leaveFreely();
      router.dismissTo({ pathname: "/event/[id]", params: { id: event.id } });
    },
  });

  const canSave =
    title.trim().length >= 3 &&
    startsAt !== null &&
    !isTimeInvalid &&
    !isEndEarly &&
    !speakerText.trim() &&
    !save.isPending;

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
          <Field
            label="Oturum adı"
            value={title}
            onChangeText={setTitle}
            maxLength={MAX_SESSION_TITLE}
          />

          <View>
            <Field
              label="Tarih"
              placeholder="GG.AA.YYYY"
              keyboardType="numbers-and-punctuation"
              value={date}
              onChangeText={setDate}
            />
            <View className="mt-5 flex-row gap-3">
              <View className="flex-1">
                <Field
                  label="Başlangıç"
                  placeholder="SS:DD"
                  keyboardType="numbers-and-punctuation"
                  value={start}
                  onChangeText={setStart}
                />
              </View>
              <View className="flex-1">
                <Field
                  label="Bitiş (isteğe bağlı)"
                  placeholder="SS:DD"
                  keyboardType="numbers-and-punctuation"
                  value={end}
                  onChangeText={setEnd}
                />
              </View>
            </View>
            {isTimeInvalid || isEndEarly ? (
              <Text className="mt-2 text-sm text-red-400">
                {isTimeInvalid
                  ? "Tarihi 05.03.2027, saati 13:00 gibi yaz."
                  : "Bitiş saati başlangıçtan sonra olmalı."}
              </Text>
            ) : null}
          </View>

          <SpeakerPicker
            speakers={speakers}
            onChange={setSpeakers}
            text={speakerText}
            onChangeText={setSpeakerText}
          />
          {speakerText.trim() ? (
            <Text className="text-sm text-zinc-400">
              Kaydetmek için yazdığın konuşmacıyı ekle ya da alanı temizle.
            </Text>
          ) : null}

          <Field
            label="Açıklama"
            value={description}
            onChangeText={setDescription}
            maxLength={MAX_SESSION_DESCRIPTION}
            multiline
            textAlignVertical="top"
          />

          {save.error || remove.error ? (
            <Text className="text-sm text-red-400">
              {save.error?.message ?? "Oturum silinemedi. Tekrar dene."}
            </Text>
          ) : null}

          {session ? (
            <Pressable
              onPress={() =>
                confirmDelete("Oturum ve soruları silinsin mi?", () => remove.mutate())
              }
              disabled={remove.isPending}
              className="items-center rounded-xl border border-zinc-800 py-3.5 active:bg-zinc-900"
              accessibilityRole="button"
            >
              <Text className="font-medium text-red-400">Oturumu sil</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
