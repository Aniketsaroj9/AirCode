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

    private var lastCropRect: android.graphics.Rect? = null
    private var missedFramesCount = 0

    @SuppressLint("UnsafeOptInUsageError")
    override fun analyze(imageProxy: ImageProxy) {
        val mediaImage = imageProxy.image
        if (mediaImage != null) {
            // Apply last crop rect if available (D-01)
            lastCropRect?.let { rect ->
                // Ensure crop rect is within image boundaries
                val imageWidth = imageProxy.width
                val imageHeight = imageProxy.height
                val safeRect = android.graphics.Rect(
                    rect.left.coerceIn(0, imageWidth),
                    rect.top.coerceIn(0, imageHeight),
                    rect.right.coerceIn(0, imageWidth),
                    rect.bottom.coerceIn(0, imageHeight)
                )
                if (safeRect.width() > 0 && safeRect.height() > 0) {
                    imageProxy.setCropRect(safeRect)
                }
            }

            val image = InputImage.fromMediaImage(
                mediaImage,
                imageProxy.imageInfo.rotationDegrees
            )

            scanner.process(image)
                .addOnSuccessListener { barcodes ->
                    if (barcodes.isNotEmpty()) {
                        missedFramesCount = 0
                        val box = barcodes.firstOrNull()?.boundingBox
                        if (box != null) {
                            // Expand crop rect by ~20% padding
                            val padW = (box.width() * 0.2f).toInt()
                            val padH = (box.height() * 0.2f).toInt()
                            lastCropRect = android.graphics.Rect(
                                box.left - padW,
                                box.top - padH,
                                box.right + padW,
                                box.bottom + padH
                            )
                        }
                        for (barcode in barcodes) {
                            val rawValue = barcode.rawValue
                            if (rawValue != null) {
                                onQrCodeDetected(rawValue)
                            }
                        }
                    } else {
                        missedFramesCount++
                        if (missedFramesCount >= 3) {
                            lastCropRect = null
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
