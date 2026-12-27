import Ionicons from "@expo/vector-icons/Ionicons";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Link } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ListingList } from "@/components/listing-list";
import { MessagesLink } from "@/components/messages-link";
import { PostList } from "@/components/post-list";
import { SegmentedTabs } from "@/components/segmented-tabs";
import {
  fetchFeedPage,
  fetchFollowingPage,
  nextCursor,
  postKeys,
} from "@/lib/posts";
import { useRefreshOnFocus } from "@/lib/use-refresh";

type Tab = "all" | "following" | "listings";

const TABS: { id: Tab; title: string }[] = [
  { id: "all", title: "Herkes" },
  { id: "following", title: "Takip" },
  { id: "listings", title: "İlanlar" },
];

export default function FeedScreen() {
  const [tab, setTab] = useState<Tab>("all");

  return (
    <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
      <View className="flex-row items-center justify-between px-4 py-3">
        <Text className="text-xl font-bold text-white">devfeed</Text>
        <View className="flex-row items-center gap-6">
          <MessagesLink />
          <Link href="/compose" accessibilityLabel="Yeni gönderi" className="-m-2 p-2">
            <Ionicons name="create-outline" size={24} color="#60a5fa" />
          </Link>
        </View>
      </View>

      <SegmentedTabs tabs={TABS} selected={tab} onSelect={setTab} />

      {tab === "all" ? <AllPosts /> : tab === "following" ? <FollowingPosts /> : <ListingList />}
    </SafeAreaView>
  );
}

function AllPosts() {
  const feed = useInfiniteQuery({
    queryKey: postKeys.feed,
    queryFn: ({ pageParam }) => fetchFeedPage(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: nextCursor,
  });

  useRefreshOnFocus(postKeys.feed);

  return (
    <PostList query={feed} emptyTitle="Akış boş." emptyHint="İlk gönderiyi sen yaz." />
  );
}

function FollowingPosts() {
  const feed = useInfiniteQuery({
    queryKey: postKeys.following,
    queryFn: ({ pageParam }) => fetchFollowingPage(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: nextCursor,
  });

  useRefreshOnFocus(postKeys.following);

  return (
    <PostList
      query={feed}
      emptyTitle="Burada takip ettiklerinin gönderileri çıkar."
      emptyHint="Bir gönderide yazarın adına dokunup profilinden takip edebilirsin."
    />
  );
}
