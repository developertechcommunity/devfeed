import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { SafeAreaView } from "react-native-safe-area-context";

import { BlogList } from "@/components/blog-list";
import { PostList } from "@/components/post-list";
import { ScreenHeader } from "@/components/screen-header";
import { SegmentedTabs } from "@/components/segmented-tabs";
import { fetchSavedPage, PAGE_SIZE, postKeys } from "@/lib/posts";
import { useRefreshOnFocus } from "@/lib/use-refresh";

type Tab = "posts" | "blog";

const TABS: { id: Tab; title: string }[] = [
  { id: "posts", title: "Gönderiler" },
  { id: "blog", title: "Blog yazıları" },
];

export default function SavedScreen() {
  const [tab, setTab] = useState<Tab>("posts");

  return (
    <SafeAreaView className="flex-1 bg-zinc-950" edges={["top"]}>
      <ScreenHeader title="Kaydedilenler" />
      <SegmentedTabs tabs={TABS} selected={tab} onSelect={setTab} />
      {tab === "posts" ? (
        <SavedPosts />
      ) : (
        <BlogList
          list="saved"
          emptyText="Kaydettiğin yazı yok."
          emptyHint="Bir yazının altındaki yer imine dokun, burada dursun."
        />
      )}
    </SafeAreaView>
  );
}

function SavedPosts() {
  const saved = useInfiniteQuery({
    queryKey: postKeys.saved,
    queryFn: ({ pageParam }) => fetchSavedPage(pageParam),
    initialPageParam: null as string | null,
    // Sıra kaydetme zamanına göre, imleç de öyle
    getNextPageParam: (lastPage) =>
      lastPage.length < PAGE_SIZE
        ? undefined
        : (lastPage[lastPage.length - 1].saved_at ?? undefined),
  });
  useRefreshOnFocus(postKeys.saved);

  return (
    <PostList
      query={saved}
      emptyTitle="Kaydettiğin gönderi yok."
      emptyHint="Bir gönderinin altındaki yer imine dokun, burada dursun. Neyi kaydettiğini diğer üyeler görmez."
    />
  );
}
