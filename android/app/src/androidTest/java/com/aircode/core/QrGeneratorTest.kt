package com.aircode.core

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Instrumented unit test for QrGenerator.
 * Verifies that the bitmap generation executes correctly under the Android runtime.
 */
@RunWith(AndroidJUnit4::class)
class QrGeneratorTest {

    @Test
    fun testGenerateQrBitmap_success() {
        val content = "AirCode-test-payload-chunk-0"
        val size = 256
        val bitmap = QrGenerator.generateQrBitmap(content, size)

        assertNotNull("Generated QR bitmap should not be null", bitmap)
        assertEquals("Width must match requested size", size, bitmap?.width)
        assertEquals("Height must match requested size", size, bitmap?.height)
    }

    @Test
    fun testGenerateQrBitmap_emptyContent_returnsNull() {
        val bitmap = QrGenerator.generateQrBitmap("", 256)
        assertNull("Bitmap should be null for empty content", bitmap)
    }

    @Test
    fun testGenerateQrBitmap_invalidSize_returnsNull() {
        val bitmap = QrGenerator.generateQrBitmap("content", -10)
        assertNull("Bitmap should be null for negative size", bitmap)
    }
}
