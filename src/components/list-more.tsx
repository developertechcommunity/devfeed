import type { ReactNode } from "react";
import { ActivityIndicator, Text, View } from "react-native";

export type MoreQuery = {
  hasNextPage: boolean;
  isFetching: boolean;
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  fetchNextPage: () => unknown;
};

export function loadMore(query: MoreQuery) {
  // Hata sonrası kaydırdıkça durmadan denemesin, altta "Tekrar dene" var
  if (query.hasNextPage && !query.isFetching && !query.isFetchNextPageError) {
    query.fetchNextPage();
  }
}

// Sayfa sayfa yüklenen listenin sonu: yükleniyor, yüklenemedi ya da verilen içerik
export function ListMore({ query, children }: { query: MoreQuery; children?: ReactNode }) {
  if (query.isFetchingNextPage) {
    return (
      <View className="py-6">
        <ActivityIndicator color="#60a5fa" />
      </View>
    );
  }
  if (query.isFetchNextPageError) {
    return (
      <Text
        onPress={() => query.fetchNextPage()}
        className="py-6 text-center text-sm text-blue-400"
        accessibilityRole="button"
      >
        Devamı yüklenemedi. Tekrar dene
      </Text>
    );
  }
  return children;
}
