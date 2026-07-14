package com.aircode.core

import android.annotation.SuppressLint
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage

/**
 * Custom CameraX ImageAnalysis Analyzer integrating ML Kit Barcode Scanning.
 * Runs asynchronously to prevent frame drop rate.
 *
 * @param onQrCodeDetected Callback triggered with the raw text payload of the detected QR code
 */
class QrImageAnalyzer(
    private val onQrCodeDetected: (String) -> Unit
) : ImageAnalysis.Analyzer {

    // Configure ML Kit scanner to scan QR codes ONLY to optimize processing latency
    private val options = BarcodeScannerOptions.Builder()
        .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
        .build()

    private val scanner = BarcodeScanning.getClient(options)

    @SuppressLint("UnsafeOptInUsageError")
    override fun analyze(imageProxy: ImageProxy) {
        val mediaImage = imageProxy.image
        if (mediaImage != null) {
            val image = InputImage.fromMediaImage(
                mediaImage,
                imageProxy.imageInfo.rotationDegrees
            )

            scanner.process(image)
                .addOnSuccessListener { barcodes ->
                    for (barcode in barcodes) {
                        val rawValue = barcode.rawValue
                        if (rawValue != null) {
                            onQrCodeDetected(rawValue)
                        }
                    }
                }
                .addOnFailureListener { e ->
                    e.printStackTrace()
                }
                .addOnCompleteListener {
                    // CRITICAL: Always release the imageProxy frame buffer on completion!
                    // Otherwise, CameraX analyzer pipeline halts frame delivery.
                    imageProxy.close()
                }
        } else {
            // Safety fallback if mediaImage is null
            imageProxy.close()
        }
    }
}
