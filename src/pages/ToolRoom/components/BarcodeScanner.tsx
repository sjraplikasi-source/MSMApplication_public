// src/pages/ToolRoom/components/BarcodeScanner.tsx

import React, { useEffect, useRef } from "react";
import { X, Camera } from "lucide-react";
import { BrowserMultiFormatReader } from "@zxing/library";

interface BarcodeScannerProps {
  onScan: (result: string) => void;
  onClose: () => void;
}

type ScannerControls = {
  stop: () => void;
};

export function BarcodeScanner({
  onScan,
  onClose,
}: BarcodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  // Simpan callback terbaru tanpa me-restart scanner
  const callbacksRef = useRef({ onScan, onClose });
  callbacksRef.current = { onScan, onClose };

  useEffect(() => {
    let active = true;
    let scanHandled = false;

    let controls: ScannerControls | null = null;

    const reader = new BrowserMultiFormatReader();

    const stopScanner = () => {
      try {
        controls?.stop();
      } catch (error) {
        console.warn("Gagal menghentikan kamera:", error);
      }

      try {
        reader.reset();
      } catch (error) {
        console.warn("Gagal reset scanner:", error);
      }
    };

    const startScanner = async () => {
      try {
        const devices = await reader.listVideoInputDevices();

        if (!active) return;

        if (devices.length === 0) {
          alert("Tidak ada kamera yang tersedia.");
          callbacksRef.current.onClose();
          return;
        }

        // Pilih kamera belakang jika tersedia
        const rearCamera =
          devices.find((device) =>
            /back|rear|environment/i.test(device.label)
          ) || devices[devices.length - 1];

        const videoElement = videoRef.current;

        if (!videoElement) return;

        controls = await reader.decodeFromVideoDevice(
          rearCamera.deviceId,
          videoElement,
          (result) => {
            if (!active || !result || scanHandled) return;

            const scannedValue = result.getText().trim();

            if (!scannedValue) return;

            // Kunci agar QR tidak diproses berulang
            scanHandled = true;

            // Hentikan kamera sebelum callback
            stopScanner();

            callbacksRef.current.onScan(scannedValue);
            callbacksRef.current.onClose();
          }
        );

        // Jika komponen sudah ditutup ketika kamera mulai,
        // langsung hentikan kamera.
        if (!active) {
          stopScanner();
        }
      } catch (error) {
        if (!active) return;

        console.error("Scanner error:", error);

        alert(
          "Gagal mengakses kamera. Pastikan izin kamera diizinkan."
        );

        callbacksRef.current.onClose();
      }
    };

    void startScanner();

    return () => {
      active = false;
      stopScanner();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black bg-opacity-80 p-4">
      <div className="relative w-full max-w-md bg-white rounded-lg shadow-lg overflow-hidden">

        <div className="flex justify-between items-center p-3 border-b bg-gray-100">
          <div className="flex items-center gap-2 text-gray-800 font-semibold">
            <Camera className="h-5 w-5" />
            <span>Scanning Tool Barcode</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-gray-500 hover:text-gray-800"
            title="Tutup Scanner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-2">
          <video
            ref={videoRef}
            className="w-full h-64 bg-black rounded-md"
            autoPlay
            muted
            playsInline
          />
        </div>

        <div className="p-3 text-center text-gray-600 text-sm border-t bg-gray-50">
          Arahkan kamera ke QR Code alat.
          Scanner akan menutup otomatis setelah terdeteksi.
        </div>

      </div>
    </div>
  );
}
