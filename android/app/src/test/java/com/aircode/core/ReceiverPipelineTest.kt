package com.aircode.core

import android.util.Base64
import org.junit.Assert.*
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * JVM unit tests for the Receiver-side packet extraction and RS correction pipeline.
 * Ensures compatibility with simulated errors.
 */
class ReceiverPipelineTest {

    private val payloadText = "Sender-test-data-payload-string-with-parity-check"

    @Test
    fun testParseAndDecodeCorrectedChunk() {
        val payloadBytes = payloadText.toByteArray(Charsets.UTF_8)
        val parity = ReedSolomon.rsEncode(payloadBytes)

        // 1. Build a mock packet string
        val packet = ByteBuffer.allocate(13 + payloadBytes.size)
            .order(ByteOrder.BIG_ENDIAN)
        packet.putShort(5.toShort())      // index
        packet.putShort(10.toShort())     // total
        packet.put(0x80.toByte())         // flags (compressed)
        packet.put(parity)                // parity
        packet.put(payloadBytes)

        val packetBase64 = Base64.encodeToString(packet.array(), Base64.NO_WRAP)

        // 2. Parse packet normally
        val parsed = Chunker.parseChunk(packetBase64)
        assertEquals(5, parsed.index)
        assertEquals(10, parsed.total)
        assertEquals(0x80.toByte(), parsed.flags)
        assertEquals(payloadText, parsed.payloadStr)
    }

    @Test
    fun testParseAndDecodeWithCorruptedPayloadBytes() {
        val payloadBytes = payloadText.toByteArray(Charsets.UTF_8)
        val parity = ReedSolomon.rsEncode(payloadBytes)

        // Build base packet
        val packet = ByteBuffer.allocate(13 + payloadBytes.size)
            .order(ByteOrder.BIG_ENDIAN)
        packet.putShort(2.toShort())
        packet.putShort(20.toShort())
        packet.put(0x00.toByte())
        packet.put(parity)
        packet.put(payloadBytes)

        val rawBytes = packet.array()

        // Corrupt up to 3 bytes in the payload (bytes 13+)
        // RS corrections allows t=4 errors since parity size is 8.
        rawBytes[15] = (rawBytes[15].toInt() xor 0x5A).toByte()
        rawBytes[20] = (rawBytes[20].toInt() xor 0xA5).toByte()
        rawBytes[25] = (rawBytes[25].toInt() xor 0xFF).toByte()

        val packetBase64 = Base64.encodeToString(rawBytes, Base64.NO_WRAP)

        // Parse and check if RS correctly resolves it
        val parsed = Chunker.parseChunk(packetBase64)
        assertEquals(2, parsed.index)
        assertEquals(20, parsed.total)
        assertEquals(payloadText, parsed.payloadStr)
    }
}
