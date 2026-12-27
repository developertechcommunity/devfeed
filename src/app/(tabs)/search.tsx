import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PostList } from "@/components/post-list";
import { SearchField } from "@/components/search-field";
import { SegmentedTabs } from "@/components/segmented-tabs";
import { UserList } from "@/components/user-list";
import { nextCursor, postKeys, searchPosts } from "@/lib/posts";
import { profileKeys, searchProfiles } from "@/lib/profiles";
import { useDebounced } from "@/lib/use-debounced";

const MIN_QUERY = 2;

type Tab = "people" | "posts";

const TABS: { id: Tab; title: string }[] = [
  { id: "people", title: "Kişiler" },
  { id: "posts", title: "Gönderiler" },
];

export default function SearchScreen() {
  const [text, setText] = useState("");
  const [tab, setTab] = useState<Tab>("people");

  // "@ada" yazan da "ada"yı bulsun
  const query = useDebounced(text.trim().replace(/^@/, ""));

  return (
    <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
      <SearchField
        placeholder="Kişi, teknoloji, gönderi ya da kod"
        value={text}
        onChangeText={setText}
      />

      <SegmentedTabs tabs={TABS} selected={tab} onSelect={setTab} />

      {query.length < MIN_QUERY ? (
        <Text className="px-8 py-20 text-center text-sm text-zinc-500">
          Aramak için en az {MIN_QUERY} harf yaz.
        </Text>
      ) : tab === "people" ? (
        <PeopleResults query={query} />
      ) : (
        <PostResults query={query} />
      )}
    </SafeAreaView>
  );
}

function PeopleResults({ query }: { query: string }) {
  const people = useQuery({
    queryKey: profileKeys.search(query),
    queryFn: () => searchProfiles(query),
  });

  return (
    <UserList
      users={people.data}
      isLoading={people.isLoading}
      error={people.error}
      emptyText="Kimse bulunamadı."
      onRetry={() => people.refetch()}
    />
  );
}

function PostResults({ query }: { query: string }) {
  const posts = useInfiniteQuery({
    queryKey: postKeys.search(query),
    queryFn: ({ pageParam }) => searchPosts(query, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: nextCursor,
  });

  return <PostList query={posts} emptyTitle="Gönderi bulunamadı." />;
}
