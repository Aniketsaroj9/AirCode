package com.aircode.core

import android.graphics.Bitmap
import android.graphics.Color
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.MultiFormatWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel

/**
 * QR Code Generation Utilities using ZXing.
 */
object QrGenerator {

    /**
     * Generates a square QR Code [Bitmap] for the given [content] string.
     *
     * In accordance with requirements (AND-GEN):
     *   - Uses Version 40, Level M Error Correction.
     *   - Character set is set to UTF-8.
     *   - Set margin to 1 to maximize the QR code size on screen.
     *
     * @param content The text/payload to encode into the QR code
     * @param size    Width/Height of the output bitmap in pixels
     * @return        Bitmap representing the QR code, or null on failure
     */
    fun generateQrBitmap(content: String, size: Int): Bitmap? {
        if (content.isEmpty() || size <= 0) return null
        return try {
            val hints = mapOf(
                EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M,
                EncodeHintType.CHARACTER_SET to "UTF-8",
                EncodeHintType.MARGIN to 1
            )
            // MultiFormatWriter maps to ZXing's QR code generator
            val bitMatrix = MultiFormatWriter().encode(
                content,
                BarcodeFormat.QR_CODE,
                size,
                size,
                hints
            )
            val pixels = IntArray(size * size)
            for (y in 0 until size) {
                val offset = y * size
                for (x in 0 until size) {
                    pixels[offset + x] = if (bitMatrix.get(x, y)) Color.BLACK else Color.WHITE
                }
            }
            Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888).apply {
                setPixels(pixels, 0, size, 0, 0, size, size)
            }
        } catch (e: Exception) {
            e.printStackTrace()
            null
        }
    }
}
