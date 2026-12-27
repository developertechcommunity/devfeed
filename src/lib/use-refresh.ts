import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

// Sekmeler kapanmadığı için geri dönüldüğünde eski veri duruyor; bayatladıysa yeniler.
// queryKey sabit olmalı, her çizimde yeni dizi verilirse durmadan çalışır.
export function useRefreshOnFocus(queryKey: QueryKey) {
  const queryClient = useQueryClient();

  useFocusEffect(
    useCallback(() => {
      queryClient.refetchQueries(
        { queryKey, type: "active", stale: true },
        // İlk açılışta zaten süren isteği iptal etmesin
        { cancelRefetch: false }
      );
    }, [queryClient, queryKey])
  );
}

// Aşağı çekince dönen gösterge yalnızca kullanıcı çektiğinde görünsün,
// arka plandaki yenilemelerde liste oynamasın
export function usePullToRefresh(refresh: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);

  async function onRefresh() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  return { refreshing, onRefresh };
}
