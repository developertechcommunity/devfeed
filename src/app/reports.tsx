import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { LoadState } from "@/components/load-state";
import { PostPhotos } from "@/components/post-photos";
import { ScreenHeader } from "@/components/screen-header";
import { SegmentedTabs } from "@/components/segmented-tabs";
import { UserList } from "@/components/user-list";
import { RowButton } from "@/components/user-row";
import { blogKeys } from "@/lib/blog";
import { commentKeys } from "@/lib/comments";
import { confirmAction } from "@/lib/confirm";
import { listingKeys } from "@/lib/listings";
import { fetchSuspendedUsers, organizerKeys } from "@/lib/organizers";
import { emptyPhotoTrash } from "@/lib/photos";
import { postKeys } from "@/lib/posts";
import { programKeys } from "@/lib/program";
import {
  fetchOpenReports,
  liftSuspension,
  REASONS,
  resolveReport,
  safetyKeys,
} from "@/lib/safety";
import { timeAgo } from "@/lib/time";
import { usePullToRefresh } from "@/lib/use-refresh";
import type { ReportAction, ReportRow } from "@/types/db";

type Tab = "open" | "suspended";

const TABS: { id: Tab; title: string }[] = [
  { id: "open", title: "Bekleyen" },
  { id: "suspended", title: "Durdurulanlar" },
];

export default function ReportsScreen() {
  const [tab, setTab] = useState<Tab>("open");

  return (
    <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
      <ScreenHeader title="Şikâyetler" />
      <SegmentedTabs tabs={TABS} selected={tab} onSelect={setTab} />
      {tab === "open" ? <OpenReports /> : <SuspendedUsers />}
    </SafeAreaView>
  );
}

// Yazması durdurulan üyeler
function SuspendedUsers() {
  const queryClient = useQueryClient();
  const suspended = useQuery({
    queryKey: organizerKeys.suspended,
    queryFn: fetchSuspendedUsers,
    staleTime: 0,
  });
  const lift = useMutation({
    mutationFn: liftSuspension,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["suspension"] }),
  });

  return (
    <>
      {lift.error ? (
        <Text className="px-4 pt-3 text-sm text-red-400">Açılamadı. Tekrar dene.</Text>
      ) : null}
      <UserList
        users={suspended.data}
        isLoading={suspended.isLoading}
        error={suspended.error}
        emptyText="Yazması durdurulan kimse yok."
        onRetry={() => suspended.refetch()}
        renderAction={(member) => (
          <RowButton
            title="Yeniden aç"
            label={`${member.display_name ?? member.username} yeniden yazabilsin`}
            disabled={lift.isPending}
            onPress={() => lift.mutate(member.id)}
          />
        )}
      />
    </>
  );
}

function OpenReports() {
  const reports = useQuery({
    queryKey: safetyKeys.reportList,
    queryFn: fetchOpenReports,
    staleTime: 0,
  });
  const pull = usePullToRefresh(reports.refetch);

  return (
    <FlatList
      data={reports.data}
      keyExtractor={(item) => `${item.target_kind}-${item.target_id}`}
      renderItem={({ item }) => <ReportCard report={item} />}
      refreshControl={
        <RefreshControl {...pull} tintColor="#60a5fa" />
      }
      ListEmptyComponent={
        <LoadState
          isLoading={reports.isLoading}
          error={reports.error}
          errorText="Şikâyetler yüklenemedi."
          emptyText="Bekleyen şikâyet yok."
          onRetry={() => reports.refetch()}
        />
      }
    />
  );
}

// Özel mesajı organizatör başka yerde açamaz, o yüzden metni burada kısaltılmıyor
const REMOVE_QUESTION = {
  post: "Bu gönderi silinsin mi?",
  comment: "Bu yorum silinsin mi?",
  message: "Bu mesaj iki taraftan da silinsin mi?",
  question: "Bu soru silinsin mi?",
  listing: "Bu ilan silinsin mi?",
};
const KIND = { post: "Gönderi", comment: "Yorum", message: "Özel mesaj", question: "Soru", listing: "İlan", user: "Kişi" };

function ReportCard({ report }: { report: ReportRow }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { target_kind, post_id, blog_post_id, user_id, can_suspend } = report;
  const name = report.display_name ?? report.username;
  const isUser = target_kind === "user";

  const resolve = useMutation({
    mutationFn: (action: ReportAction) => resolveReport(report, action),
    onSuccess: (_data, action) => {
      queryClient.invalidateQueries({ queryKey: safetyKeys.reports });
      if (action !== "dismiss") {
        if (report.photos.length) emptyPhotoTrash().catch(() => {});
        queryClient.invalidateQueries({ queryKey: postKeys.all });
        queryClient.invalidateQueries({ queryKey: commentKeys.all });
        queryClient.invalidateQueries({ queryKey: blogKeys.all });
        queryClient.invalidateQueries({ queryKey: listingKeys.all });
        queryClient.invalidateQueries({ queryKey: programKeys.all });
        queryClient.invalidateQueries({ queryKey: safetyKeys.suspension(user_id) });
        queryClient.invalidateQueries({ queryKey: organizerKeys.suspended });
      }
    },
  });

  return (
    <View className="border-b border-zinc-900 px-4 py-5">
      <Pressable
        onPress={() => router.push({ pathname: "/user/[id]", params: { id: user_id } })}
        className="flex-row items-center gap-3"
        accessibilityLabel={`${name} profilini aç`}
        accessibilityRole="button"
      >
        <Avatar name={name} url={report.avatar_url} />
        <View className="flex-1">
          <Text className="font-semibold text-white" numberOfLines={1}>
            {name}
          </Text>
          <Text className="text-sm text-zinc-500" numberOfLines={1}>
            {KIND[target_kind]} · {report.event_title ?? (blog_post_id ? "Blog" : "Genel")} ·{" "}
            {timeAgo(report.last_report_at)}
          </Text>
        </View>
      </Pressable>

      <Text className="mt-3 text-[15px] text-zinc-200">
        {report.report_count} şikâyet:{" "}
        {REASONS.filter((item) => report.reasons.includes(item.id))
          .map((item) => item.title.toLocaleLowerCase("tr"))
          .join(", ")}
      </Text>
      {report.notes.map((note, index) => (
        <Text key={index} className="mt-1 text-sm leading-5 text-zinc-400">
          “{note}”
        </Text>
      ))}

      {report.snapshot ? (
        <View className="mt-3 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2.5">
          <Text className="text-sm leading-5 text-zinc-300" numberOfLines={target_kind === "message" ? undefined : 8}>
            {report.snapshot}
          </Text>
        </View>
      ) : null}
      {report.photos.length ? (
        <PostPhotos postId={report.target_id} photos={report.photos} authorName={name} />
      ) : null}
      {post_id ? (
        <Text
          onPress={() => router.push({ pathname: "/post/[id]", params: { id: post_id } })}
          className="mt-2 self-start text-sm text-blue-400"
          accessibilityRole="button"
        >
          Gönderiyi aç
        </Text>
      ) : null}

      {target_kind === "listing" ? (
        <Text
          onPress={() => router.push({ pathname: "/listing/[id]", params: { id: report.target_id } })}
          className="mt-2 self-start text-sm text-blue-400"
          accessibilityRole="button"
        >
          İlanı aç
        </Text>
      ) : null}
      {blog_post_id ? (
        <Text
          onPress={() => router.push({ pathname: "/blog/[id]", params: { id: blog_post_id } })}
          className="mt-2 self-start text-sm text-blue-400"
          accessibilityRole="button"
        >
          Yazıyı aç
        </Text>
      ) : null}

      <View className="mt-4 flex-row flex-wrap gap-2">
        <ActionButton
          title="Sorun yok"
          disabled={resolve.isPending}
          onPress={() => resolve.mutate("dismiss")}
        />
        {target_kind === "user" ? null : (
          <ActionButton
            title="Kaldır"
            danger
            disabled={resolve.isPending}
            onPress={() =>
              confirmAction(REMOVE_QUESTION[target_kind], "Kaldır", () =>
                resolve.mutate("remove")
              )
            }
          />
        )}
        {can_suspend ? (
          <ActionButton
            title={isUser ? "Yazmasını durdur" : "Kaldır ve yazmasını durdur"}
            danger
            disabled={resolve.isPending}
            onPress={() =>
              confirmAction(
                `${isUser ? "" : "İçerik silinsin, "}${name} artık yazamasın mı? Gönderi, yorum, soru, ilan ve mesaj yazamaz; beğenemez, takip edemez, profilini değiştiremez. Durdurulanlar listesinden geri açabilirsin.`,
                "Durdur",
                () => resolve.mutate("suspend")
              )
            }
          />
        ) : null}
      </View>
      {resolve.error ? (
        <Text className="mt-2 text-sm text-red-400">
          İşlem yapılamadı. Listeyi yenileyip tekrar dene.
        </Text>
      ) : null}
    </View>
  );
}

function ActionButton({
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
      className="rounded-xl border border-zinc-800 px-4 py-2.5 active:bg-zinc-900"
      accessibilityRole="button"
    >
      <Text className={`font-medium ${danger ? "text-red-400" : "text-white"}`}>{title}</Text>
    </Pressable>
  );
}
