import { View, Text, TouchableOpacity, TextInput, StyleSheet } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { ArrowLeft } from "lucide-react-native";
import { useState, useRef } from "react";
import { useBankStore, type ScanReturn } from "../store/bankStore";

type ScanStatus = "scanning" | "looking" | "not_found" | "error";

const MESSAGES = {
  not_found: {
    title: "We couldn’t find this product",
    body: "Items from bakeries and local shops often aren’t in the food database. You can type it in instead.",
  },
  error: {
    title: "Couldn’t look that up",
    body: "Check your connection and try again.",
  },
};

export const BarcodeScannerScreen = () => {
  const navigation = useNavigation<any>();
  // Whoever opened the scanner says where the result goes; the food log by default
  const returnTo: ScanReturn = (useRoute().params as { returnTo?: ScanReturn } | undefined)?.returnTo ?? "log";
  const { setScannedFood } = useBankStore();
  const [permission, requestPermission] = useCameraPermissions();
  // scanning: camera on; looking: one lookup in flight; not_found / error: stopped until the user picks what's next
  const [status, setStatus] = useState<ScanStatus>("scanning");
  // The camera reports the same code many times a second, so only the first one starts a lookup
  const busyRef = useRef(false);

  const scanAgain = () => {
    busyRef.current = false;
    setStatus("scanning");
  };

  const handleBarCodeScanned = async ({ data }: { data: string }) => {
    if (busyRef.current) return;
    // Product barcodes are digits only; anything else can't be in the food database
    if (!/^\d{6,14}$/.test(data)) return;
    busyRef.current = true;
    setStatus("looking");

    try {
      const res = await fetch(`https://world.openfoodfacts.org/api/v0/product/${data}.json`);
      if (!res.ok) {
        setStatus("error");
        return;
      }

      const json = await res.json();
      const product = json.product;
      if (!product) {
        setStatus("not_found");
        return;
      }

      const name = product.product_name ?? "Unknown";

      const skipPatterns = [
        /^made of/i,
        /^less than/i,
        /^contains/i,
        /^to maintain/i,
      ];

      const ingredients = product.ingredients
        ? product.ingredients
            .filter((i: any) =>
              i.rank !== undefined &&
              i.percent_estimate > 2 &&
              !skipPatterns.some(p => p.test(i.text))
            )
            .map((i: any) => i.text?.toLowerCase().trim())
            .filter(Boolean)
        : [];

      setScannedFood({ name, ingredients, returnTo });
      navigation.goBack();
    } catch {
      setStatus("error");
    }
  };

  if (!permission?.granted) {
    return (
      <View style={styles.container}>
        <View style={styles.permissionContent}>
          <Text style={styles.text}>Camera permission is required.</Text>
          <TouchableOpacity style={styles.btn} onPress={requestPermission}>
            <Text style={styles.btnText}>Grant Permission</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }


  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        onBarcodeScanned={status === "scanning" ? handleBarCodeScanned : undefined}
        barcodeScannerSettings={{ barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e"] }}
      />
      <View style={styles.overlay}>
        {status === "not_found" || status === "error" ? (
          <View style={styles.message}>
            <Text style={styles.messageTitle}>{MESSAGES[status].title}</Text>
            <Text style={styles.messageBody}>{MESSAGES[status].body}</Text>
            {status === "not_found" && (
              <TouchableOpacity style={styles.btn} onPress={() => navigation.goBack()}>
                <Text style={styles.btnText}>Enter it manually</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={status === "error" ? styles.btn : styles.cancelBtn} onPress={scanAgain}>
              <Text style={status === "error" ? styles.btnText : styles.cancelText}>
                {status === "error" ? "Try again" : "Scan another"}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Text style={styles.instructions}>
            {status === "looking" ? "Looking it up…" : "Point at the barcode on the package"}
          </Text>
        )}
        <TouchableOpacity style={styles.cancelBtn} onPress={() => navigation.goBack()}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <ArrowLeft size={18} color="#eea487" strokeWidth={2} />
            <Text style={styles.cancelText}>Cancel</Text>
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  permissionContent: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 32 },
  overlay: { position: "absolute", bottom: 60, width: "100%", alignItems: "center", gap: 12 },
  instructions: { color: "#fff", fontSize: 16, marginBottom: 8 },
  cancelBtn: { paddingVertical: 10, paddingHorizontal: 20 },
  cancelText: { color: "#eea487", fontSize: 16 },
  btn: { backgroundColor: "#C85A4A", borderRadius: 25, paddingVertical: 14, paddingHorizontal: 32 },
  btnText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  text: { color: "#fff", fontSize: 16, marginBottom: 20 },
  message: { backgroundColor: "rgba(0,0,0,0.75)", borderRadius: 20, padding: 20, marginHorizontal: 24, alignItems: "center", gap: 10 },
  messageTitle: { color: "#fff", fontSize: 18, fontWeight: "600", textAlign: "center" },
  messageBody: { color: "#ddd", fontSize: 15, textAlign: "center", marginBottom: 4 },
});
