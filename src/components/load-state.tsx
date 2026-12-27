import { ActivityIndicator, Pressable, Text, View } from "react-native";

type Props = {
  isLoading: boolean;
  error: Error | null;
  errorText: string;
  // Yükleme bitti ama gösterilecek bir şey yok
  emptyText: string;
  emptyHint?: string;
  onRetry: () => void;
  // Ekranın tamamını kaplayıp ortada dursun; listelerde gerekmiyor
  fill?: boolean;
};

// Listelerin ve ekranların yükleniyor, hata ve boş halleri.
// Tarayıcıda aşağı çekerek yenileme olmadığı için hatada düğme şart.
export function LoadState({
  isLoading,
  error,
  errorText,
  emptyText,
  emptyHint,
  onRetry,
  fill = false,
}: Props) {
  return (
    <View className={`items-center px-8 ${fill ? "flex-1 justify-center" : "py-20"}`}>
      {isLoading ? (
        <ActivityIndicator color="#60a5fa" />
      ) : error ? (
        <>
          <Text className="text-center text-base text-zinc-400">
            {errorText} Bağlantını kontrol edip tekrar dene.
          </Text>
          <Pressable
            onPress={onRetry}
            className="mt-4 rounded-xl border border-zinc-800 px-5 py-3 active:bg-zinc-900"
            accessibilityRole="button"
          >
            <Text className="font-medium text-white">Tekrar dene</Text>
          </Pressable>
          {/* Kurulumda neyin eksik olduğunu göstersin, üyeler görmesin */}
          {__DEV__ ? (
            <Text className="mt-4 text-center text-xs text-zinc-500">{error.message}</Text>
          ) : null}
        </>
      ) : (
        <>
          <Text className="text-center text-base text-zinc-400">{emptyText}</Text>
          {emptyHint ? (
            <Text className="mt-2 text-center text-sm text-zinc-500">{emptyHint}</Text>
          ) : null}
        </>
      )}
    </View>
  );
}
