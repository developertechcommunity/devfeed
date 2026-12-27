import { useInfiniteQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHeader } from "@/components/screen-header";
import { SegmentedTabs } from "@/components/segmented-tabs";
import { UserList } from "@/components/user-list";
import {
  fetchFollowList,
  FOLLOW_PAGE_SIZE,
  profileKeys,
  type FollowKind,
} from "@/lib/profiles";

const TABS: { id: FollowKind; title: string }[] = [
  { id: "followers", title: "Takipçiler" },
  { id: "following", title: "Takip edilenler" },
];

export default function FollowsScreen() {
  const params = useLocalSearchParams<{ id: string; kind?: FollowKind }>();
  const [kind, setKind] = useState<FollowKind>(
    params.kind === "following" ? "following" : "followers"
  );

  const list = useInfiniteQuery({
    queryKey: profileKeys.followList(params.id, kind),
    queryFn: ({ pageParam }) => fetchFollowList(params.id, kind, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) =>
      lastPage.length < FOLLOW_PAGE_SIZE
        ? undefined
        : lastPage[lastPage.length - 1].followed_at,
  });

  return (
    <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
      <ScreenHeader title="Takip" />
      <SegmentedTabs tabs={TABS} selected={kind} onSelect={setKind} />
      <UserList
        key={kind}
        users={list.data?.pages.flat()}
        isLoading={list.isLoading}
        error={list.error}
        emptyText={kind === "followers" ? "Henüz takipçi yok." : "Henüz kimse takip edilmiyor."}
        onRetry={() => list.refetch()}
        more={list}
      />
    </SafeAreaView>
  );
}
