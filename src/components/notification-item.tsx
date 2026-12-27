import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { Avatar } from "@/components/avatar";
import { timeAgo } from "@/lib/time";
import type { NotificationRow } from "@/types/db";

function describe({ kind, event_title }: NotificationRow): string {
  switch (kind) {
    case "comment":
      return "gönderine yorum yaptı";
    case "like":
      return "gönderini beğendi";
    case "follow":
      return "seni takip etmeye başladı";
    case "event_post":
      return `${event_title} sohbetine yazdı`;
    case "announcement":
      return `${event_title} için duyuru yaptı`;
    case "message":
      return "sana mesaj yazdı";
    case "organizer":
      return "seni organizatör yaptı";
    case "speaker":
      return `seni ${event_title} programına konuşmacı olarak ekledi`;
    case "blog_comment":
      return "blog yazına yorum yaptı";
    case "question":
      return "oturumuna soru sordu";
    // Buradaki kişi şikâyet edilen; şikâyet edenin adı hiçbir yerde geçmiyor
    case "report":
      return "hakkında yeni bir şikâyet var";
  }
}

export function NotificationItem({ notification }: { notification: NotificationRow }) {
  const router = useRouter();
  const { kind, actor_id, post_id, event_id, session_id, blog_post_id, excerpt, is_read } = notification;
  const name = notification.display_name ?? notification.username;

  function open() {
    if (kind === "report") {
      router.push("/reports");
    } else if (blog_post_id) {
      router.push({ pathname: "/blog/[id]", params: { id: blog_post_id } });
    } else if (session_id) {
      router.push({ pathname: "/session/[id]", params: { id: session_id } });
    } else if (kind === "organizer") {
      router.push("/organizers");
    } else if (kind === "message") {
      router.push({ pathname: "/messages/[id]", params: { id: actor_id } });
    } else if (kind === "event_post" && event_id) {
      router.push({ pathname: "/event/[id]", params: { id: event_id } });
    } else if (post_id) {
      router.push({ pathname: "/post/[id]", params: { id: post_id } });
    } else {
      router.push({ pathname: "/user/[id]", params: { id: actor_id } });
    }
  }

  return (
    <Pressable
      onPress={open}
      className={`flex-row gap-3 border-b border-zinc-900 px-4 py-4 active:bg-zinc-900 ${
        is_read ? "" : "bg-zinc-900"
      }`}
      accessibilityRole="button"
    >
      <Avatar name={name} url={notification.avatar_url} />

      <View className="flex-1">
        <Text className="text-[15px] leading-6 text-zinc-300">
          <Text className="font-semibold text-white">{name}</Text> {describe(notification)}
        </Text>
        {excerpt ? (
          <Text className="mt-0.5 text-sm text-zinc-500" numberOfLines={2}>
            {excerpt}
          </Text>
        ) : null}
        <Text className="mt-1 text-xs text-zinc-500">{timeAgo(notification.created_at)}</Text>
      </View>

      {is_read ? null : (
        <View
          className="mt-2 h-2 w-2 rounded-full bg-blue-400"
          accessibilityLabel="Okunmadı"
        />
      )}
    </Pressable>
  );
}
