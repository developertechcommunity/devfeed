import { Alert, Platform } from "react-native";

// Geri alınamayan işlemlerden önce sorar.
// Alert.alert web'de hiçbir şey göstermediği için orada tarayıcının penceresi kullanılıyor.
export function confirmAction(message: string, label: string, onConfirm: () => void) {
  if (Platform.OS === "web") {
    if (window.confirm(message)) onConfirm();
    return;
  }

  Alert.alert(message, undefined, [
    { text: "Vazgeç", style: "cancel" },
    { text: label, style: "destructive", onPress: onConfirm },
  ]);
}

export function confirmDelete(message: string, onConfirm: () => void) {
  confirmAction(message, "Sil", onConfirm);
}
