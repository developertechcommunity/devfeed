import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { EventAnnouncements } from "@/components/event-announcements";
import { EventCalendar } from "@/components/event-calendar";
import { EventFacts } from "@/components/event-card";
import { EventCode } from "@/components/event-code";
import { EventFeedback } from "@/components/event-feedback";
import { EventProgram, ProgramPreview } from "@/components/event-program";
import { JoinEvent } from "@/components/join-event";
import { LoadState } from "@/components/load-state";
import { MyEventContent } from "@/components/my-event-content";
import { PostList } from "@/components/post-list";
import { RemovedAttendees } from "@/components/removed-attendees";
import { ScreenHeader } from "@/components/screen-header";
import { SearchField } from "@/components/search-field";
import { SegmentedTabs } from "@/components/segmented-tabs";
import { UserList } from "@/components/user-list";
import { RowButton } from "@/components/user-row";
import { useAuth } from "@/lib/auth";
import { confirmAction } from "@/lib/confirm";
import {
  ATTENDEE_PAGE_SIZE,
  eventKeys,
  fetchAttendees,
  fetchEvent,
  fetchEventSkills,
  leaveEvent,
} from "@/lib/events";
import { removeAttendee } from "@/lib/organizers";
import { CHAT_REFRESH, fetchEventPage, nextCursor, postKeys } from "@/lib/posts";
import { programKeys } from "@/lib/program";
import { useDebounced } from "@/lib/use-debounced";
import type { EventRow } from "@/types/db";

type Tab = "posts" | "program" | "attendees";

const TABS: { id: Tab; title: string }[] = [
  { id: "posts", title: "Sohbet" },
  { id: "program", title: "Program" },
  { id: "attendees", title: "Katılımcılar" },
];

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tab, setTab] = useState<Tab>("posts");

  const query = useQuery({
    queryKey: eventKeys.detail(id),
    queryFn: () => fetchEvent(id),
  });
  const event = query.data;

  if (!event) {
    return (
      <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
        <ScreenHeader title="Etkinlik" />
        <LoadState
          fill
          isLoading={query.isLoading}
          error={query.error}
          errorText="Etkinlik yüklenemedi."
          emptyText="Bu etkinlik artık yok."
          onRetry={() => query.refetch()}
        />
      </SafeAreaView>
    );
  }

  const isInside = event.joined_by_me || event.can_manage;

  return (
    <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
      <ScreenHeader title={event.title} />

      {!isInside ? (
        <ScrollView contentContainerClassName="p-4" keyboardShouldPersistTaps="handled">
          <EventIntro event={event} />
          <JoinEvent event={event} />
          <ProgramPreview event={event} />
          <MyEventContent eventId={event.id} />
        </ScrollView>
      ) : (
        <>
          <SegmentedTabs tabs={TABS} selected={tab} onSelect={setTab} />
          {tab === "posts" ? (
            <EventPosts event={event} />
          ) : tab === "program" ? (
            <EventProgram event={event} />
          ) : (
            <EventAttendees event={event} />
          )}
        </>
      )}
    </SafeAreaView>
  );
}

function EventIntro({ event }: { event: EventRow }) {
  return (
    <View>
      <Text className="text-2xl font-bold text-white">{event.title}</Text>
      <Text className="mt-1 text-sm text-zinc-500">{event.community_name}</Text>
      <EventFacts event={event} />
      <EventCalendar event={event} />
      {event.description ? (
        <Text className="mt-4 text-[15px] leading-6 text-zinc-300">
          {event.description}
        </Text>
      ) : null}
    </View>
  );
}

function EventPosts({ event }: { event: EventRow }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isFocused = useIsFocused();

  const posts = useInfiniteQuery({
    queryKey: postKeys.event(event.id),
    queryFn: ({ pageParam }) => fetchEventPage(event.id, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: nextCursor,
    // Sohbet açıkken yeni mesajlar kendiliğinden gelsin
    refetchInterval: isFocused ? CHAT_REFRESH : false,
  });

  return (
    <PostList
      query={posts}
      showEvent={false}
      canManageEvent={event.can_manage}
      onRefresh={() =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: postKeys.announcements(event.id) }),
          queryClient.invalidateQueries({ queryKey: eventKeys.detail(event.id) }),
        ])
      }
      header={
        <View>
          <View className="border-b border-zinc-900 p-4">
            <EventIntro event={event} />
            {event.can_manage ? <EventCode event={event} /> : null}

            <Pressable
              onPress={() =>
                router.push({ pathname: "/compose", params: { eventId: event.id } })
              }
              className="mt-5 items-center rounded-xl bg-blue-600 py-3.5 active:bg-blue-700"
              accessibilityRole="button"
            >
              <Text className="font-semibold text-white">Katılımcılara yaz</Text>
            </Pressable>

            <EventFeedback event={event} />

            {event.can_manage ? (
              <Pressable
                onPress={() =>
                  router.push({ pathname: "/edit-event/[id]", params: { id: event.id } })
                }
                className="mt-3 items-center rounded-xl border border-zinc-800 py-3.5 active:bg-zinc-900"
                accessibilityRole="button"
              >
                <Text className="font-medium text-white">Etkinliği düzenle</Text>
              </Pressable>
            ) : null}
          </View>

          <EventAnnouncements event={event} />
        </View>
      }
      emptyTitle="Sohbet henüz başlamadı."
      emptyHint="Kendini tanıt ya da etkinlikte aklında kalanı yaz."
    />
  );
}

function EventAttendees({ event }: { event: EventRow }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [text, setText] = useState("");
  const [skill, setSkill] = useState<string | null>(null);
  const search = useDebounced(text.trim().replace(/^@/, ""));

  const skills = useQuery({
    queryKey: eventKeys.skills(event.id),
    queryFn: () => fetchEventSkills(event.id),
  });

  const attendees = useInfiniteQuery({
    queryKey: eventKeys.attendees(event.id, search, skill),
    queryFn: ({ pageParam }) => fetchAttendees(event.id, search, skill, pageParam),
    // Süzgeç değişirken liste boşalıp yeniden dolmasın
    placeholderData: keepPreviousData,
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) =>
      lastPage.length < ATTENDEE_PAGE_SIZE
        ? undefined
        : lastPage[lastPage.length - 1].joined_at,
  });

  const leave = useMutation({
    mutationFn: () => leaveEvent(event.id, user!.id),
    onSuccess: () => {
      // Artık görme izni olmayan sohbet önbellekte kalmasın
      queryClient.removeQueries({ queryKey: postKeys.event(event.id) });
      return queryClient.invalidateQueries({ queryKey: eventKeys.all });
    },
  });

  const remove = useMutation({
    mutationFn: (userId: string) => removeAttendee(event.id, userId),
    onSuccess: () => {
      // Çıkarılan kişi konuşmacıysa programdan da kalkıyor
      queryClient.invalidateQueries({ queryKey: programKeys.all });
      return queryClient.invalidateQueries({ queryKey: eventKeys.all });
    },
  });

  return (
    <>
      <SearchField
        placeholder="Katılımcılarda ara"
        value={text}
        onChangeText={setText}
      />
      {skills.data?.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          className="grow-0"
          contentContainerClassName="gap-2 px-4 pb-3"
        >
          {skills.data.map((item) => {
            const isOn = item.skill === skill;
            return (
              <Pressable
                key={item.skill}
                onPress={() => setSkill(isOn ? null : item.skill)}
                className={`rounded-full border px-3.5 py-2 ${
                  isOn ? "border-blue-600 bg-blue-600" : "border-zinc-800 active:bg-zinc-900"
                }`}
                accessibilityRole="button"
                accessibilityState={{ selected: isOn }}
                accessibilityLabel={`${item.skill}, ${item.people} kişi`}
              >
                <Text className={`text-sm ${isOn ? "text-white" : "text-zinc-300"}`}>
                  {item.skill} {item.people}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      {event.can_manage ? <RemovedAttendees eventId={event.id} /> : null}
      {remove.error ? (
        <Text className="px-4 pb-3 text-sm text-red-400">{remove.error.message}</Text>
      ) : null}
      <UserList
        renderAction={(attendee) => {
          if (!event.can_manage || attendee.id === user?.id) return null;
          const name = attendee.display_name ?? attendee.username;
          return (
            <RowButton
              title="Çıkar"
              label={`${name} etkinlikten çıkarılsın`}
              danger
              disabled={remove.isPending}
              onPress={() =>
                confirmAction(
                  `${name} etkinlikten çıkarılsın mı? Sohbeti göremez, kodla da geri gelemez. Yazdıkları sohbette kalır.`,
                  "Çıkar",
                  () => remove.mutate(attendee.id)
                )
              }
            />
          );
        }}
        users={attendees.data?.pages.flat()}
        isLoading={attendees.isLoading}
        error={attendees.error}
        emptyText={search || skill ? "Bu aramaya uyan katılımcı yok." : "Henüz katılan yok."}
        onRetry={() => attendees.refetch()}
        more={attendees}
        footer={
          event.joined_by_me ? (
            <View className="items-center py-6">
              <Pressable
                onPress={() =>
                  confirmAction(
                    event.needs_code
                      ? "Etkinlikten ayrılınca sohbeti göremezsin, yazdıkların kalır. Geri dönmek için kod gerekir."
                      : "Etkinlikten ayrılınca sohbeti göremezsin, yazdıkların kalır.",
                    "Ayrıl",
                    () => leave.mutate()
                  )
                }
                disabled={leave.isPending}
                hitSlop={8}
                className="tap"
                accessibilityRole="button"
              >
                <Text className="text-sm text-zinc-500">Etkinlikten ayrıl</Text>
              </Pressable>
              {leave.error ? (
                <Text className="mt-2 text-sm text-red-400">
                  Ayrılamadın. Tekrar dene.
                </Text>
              ) : null}
            </View>
          ) : undefined
        }
      />
    </>
  );
}
