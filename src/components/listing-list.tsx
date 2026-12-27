import { useInfiniteQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";

import { ListMore, loadMore } from "@/components/list-more";
import { LoadState } from "@/components/load-state";
import { SearchField } from "@/components/search-field";
import {
  daysLeft,
  fetchListingPage,
  LISTING_PAGE_SIZE,
  listingKeys,
  listingTag,
  type ListingFilter,
} from "@/lib/listings";
import { timeAgo } from "@/lib/time";
import { useDebounced } from "@/lib/use-debounced";
import { usePullToRefresh, useRefreshOnFocus } from "@/lib/use-refresh";
import type { ListingRow } from "@/types/db";

const FILTERS: { id: ListingFilter; title: string }[] = [
  { id: "all", title: "Hepsi" },
  { id: "job", title: "İş" },
  { id: "internship", title: "Staj" },
  { id: "project", title: "Proje" },
  { id: "mine", title: "İlanlarım" },
];

// Akıştaki İlanlar sekmesi
export function ListingList() {
  const router = useRouter();
  const [filter, setFilter] = useState<ListingFilter>("all");
  const [text, setText] = useState("");
  const query = useDebounced(text.trim());

  const listings = useInfiniteQuery({
    queryKey: listingKeys.list(filter, query),
    queryFn: ({ pageParam }) => fetchListingPage(filter, query, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) =>
      lastPage.length < LISTING_PAGE_SIZE ? undefined : lastPage[lastPage.length - 1].created_at,
  });
  useRefreshOnFocus(listingKeys.all);
  const pull = usePullToRefresh(listings.refetch);

  return (
    <>
      <SearchField placeholder="İlanlarda ara" value={text} onChangeText={setText} />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        className="grow-0"
        contentContainerClassName="gap-2 px-4 pb-3"
      >
        {FILTERS.map(({ id, title }) => (
          <Pressable
            key={id}
            onPress={() => setFilter(id)}
            className={`rounded-full border px-3.5 py-2 ${
              id === filter ? "border-blue-600 bg-blue-600" : "border-zinc-800 active:bg-zinc-900"
            }`}
            accessibilityRole="button"
            accessibilityState={{ selected: id === filter }}
          >
            <Text className={`text-sm ${id === filter ? "text-white" : "text-zinc-300"}`}>
              {title}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <FlatList
        className="flex-1"
        data={listings.data?.pages.flat() ?? []}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <ListingCard listing={item} isMine={filter === "mine"} />}
        keyboardShouldPersistTaps="handled"
        onEndReached={() => loadMore(listings)}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl {...pull} tintColor="#60a5fa" />}
        ListHeaderComponent={
          <Pressable
            onPress={() => router.push({ pathname: "/edit-listing/[id]", params: { id: "new" } })}
            className="mx-4 mb-3 items-center rounded-xl border border-zinc-800 py-3 active:bg-zinc-900"
            accessibilityRole="button"
          >
            <Text className="font-medium text-white">İlan ver</Text>
          </Pressable>
        }
        ListEmptyComponent={
          <LoadState
            isLoading={listings.isLoading}
            error={listings.error}
            errorText="İlanlar yüklenemedi."
            emptyText={
              query
                ? "Bu aramaya uyan ilan yok."
                : filter === "mine"
                  ? "Henüz ilanın yok."
                  : "Burada açık ilan yok."
            }
            emptyHint={
              query ? undefined : "İş, staj ya da proje arkadaşı arıyorsan ilk ilanı sen ver."
            }
            onRetry={() => listings.refetch()}
          />
        }
        ListFooterComponent={<ListMore query={listings} />}
      />
    </>
  );
}

function ListingCard({ listing, isMine }: { listing: ListingRow; isMine: boolean }) {
  const router = useRouter();
  const { id, kind, title, place, skills, is_open, open_until, created_at } = listing;

  return (
    <Pressable
      onPress={() => router.push({ pathname: "/listing/[id]", params: { id } })}
      className="border-t border-zinc-900 px-4 py-4 active:bg-zinc-900"
      accessibilityRole="button"
      accessibilityLabel={`${listingTag(kind)}: ${title}`}
    >
      <Text className="text-sm font-semibold text-blue-400">{listingTag(kind)}</Text>
      <Text className="mt-0.5 text-lg font-bold leading-6 text-white">{title}</Text>
      {skills.length ? (
        <Text className="mt-1 text-sm text-zinc-300" numberOfLines={1}>
          {skills.join(", ")}
        </Text>
      ) : null}
      <Text className="mt-1 text-sm text-zinc-500">
        {[
          isMine
            ? is_open
              ? `${daysLeft(open_until)} gün sonra kapanır`
              : "Kapalı"
            : (listing.display_name ?? listing.username),
          place,
          timeAgo(created_at),
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
    </Pressable>
  );
}
