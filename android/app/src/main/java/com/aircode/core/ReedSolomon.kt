package com.aircode.core

/**
 * Reed-Solomon Error Correction over GF(256).
 *
 * Ported from web/src/core/reedSolomon.js — byte-for-byte compatible encoder/decoder.
 * Primitive polynomial: x^8 + x^4 + x^3 + x^2 + 1 = 0x11d (285)
 *
 * CRITICAL SIGNED-BYTE NOTE:
 * Kotlin ByteArray values range from -128 to 127. JavaScript Uint8Array values range
 * from 0 to 255. All GF table lookups MUST use `.toInt() and 0xFF` to treat bytes
 * as unsigned (0..255). Missing even one occurrence silently corrupts parity output
 * and breaks cross-platform decoding.
 *
 * All internal arithmetic uses IntArray to avoid signed overflow in intermediate
 * calculations. ByteArray is only used for input/output boundaries.
 */
object ReedSolomon {

    // GF(256) exp and log tables — IntArray avoids signed-byte range issues
    private val expTable = IntArray(512)
    private val logTable = IntArray(256)

    init {
        // Build GF(256) log and exp tables using primitive polynomial 0x11d
        // Matches the initialization loop in reedSolomon.js exactly
        var temp = 1
        for (i in 0 until 255) {
            expTable[i] = temp
            logTable[temp] = i
            temp = temp shl 1
            if (temp and 0x100 != 0) {
                temp = temp xor 0x11d  // primitive polynomial
            }
        }
        for (i in 255 until 512) {
            expTable[i] = expTable[i - 255]
        }
    }

    // GF(256) multiplication using log/exp tables
    private fun gfMul(a: Int, b: Int): Int {
        if (a == 0 || b == 0) return 0
        return expTable[logTable[a] + logTable[b]]
    }

    // GF(256) division using log/exp tables
    private fun gfDiv(a: Int, b: Int): Int {
        if (a == 0) return 0
        require(b != 0) { "Division by zero in GF(256)" }
        var diff = logTable[a] - logTable[b]
        if (diff < 0) diff += 255
        return expTable[diff]
    }

    // GF(256) polynomial evaluation, highest-degree first (matches polyEval in JS)
    private fun polyEval(poly: IntArray, x: Int): Int {
        var result = 0
        for (coeff in poly) {
            result = gfMul(result, x) xor coeff
        }
        return result
    }

    // GF(256) polynomial evaluation, lowest-degree first (matches polyEvalLowest in JS)
    private fun polyEvalLowest(poly: IntArray, x: Int): Int {
        var result = 0
        for (i in poly.indices.reversed()) {
            result = gfMul(result, x) xor poly[i]
        }
        return result
    }

    // GF(256) polynomial multiplication (matches polyMul in JS)
    private fun polyMul(a: IntArray, b: IntArray): IntArray {
        val result = IntArray(a.size + b.size - 1)
        for (i in a.indices) {
            for (j in b.indices) {
                result[i + j] = result[i + j] xor gfMul(a[i], b[j])
            }
        }
        return result
    }

    // Generate the RS generator polynomial for [nParity] symbols
    // Matches getGeneratorPolynomial() in reedSolomon.js
    private fun getGeneratorPolynomial(nParity: Int): IntArray {
        var g = intArrayOf(1)
        for (i in 0 until nParity) {
            val root = expTable[i]
            val term = intArrayOf(1, root)
            g = polyMul(g, term)
        }
        return g
    }

    /**
     * Encodes [data] bytes and returns [nParity] Reed-Solomon parity bytes.
     *
     * Produces byte-for-byte identical output to rsEncode() in web/src/core/reedSolomon.js
     * for the same input. This is a hard requirement for cross-platform QR packet decoding.
     *
     * @param data    Raw payload bytes to encode
     * @param nParity Number of parity bytes to generate (default 8 per CONTEXT.md D-10)
     * @return        [nParity] parity bytes
     */
    fun rsEncode(data: ByteArray, nParity: Int = 8): ByteArray {
        val gen = getGeneratorPolynomial(nParity)
        val rem = IntArray(nParity)

        for (byte in data) {
            // CRITICAL: .toInt() and 0xFF converts signed Kotlin byte to unsigned int (0..255)
            val feedback = (byte.toInt() and 0xFF) xor rem[0]
            for (j in 0 until nParity - 1) {
                rem[j] = rem[j + 1] xor gfMul(feedback, gen[j + 1])
            }
            rem[nParity - 1] = gfMul(feedback, gen[nParity])
        }

        // Convert unsigned int results back to Kotlin bytes
        return ByteArray(nParity) { rem[it].toByte() }
    }

    /**
     * Applies Reed-Solomon error correction to [data] using [parity] bytes.
     *
     * Implements Berlekamp-Massey → Chien search → Forney algorithm.
     * Corrects up to floor(nParity/2) = 4 byte errors when nParity = 8.
     *
     * @param data   Received payload bytes (may contain errors)
     * @param parity Received parity bytes (8 bytes)
     * @return       Corrected payload bytes (same length as [data])
     * @throws IllegalStateException if errors are uncorrectable
     */
    fun rsDecode(data: ByteArray, parity: ByteArray): ByteArray {
        val nParity = parity.size

        // Build msg = data + parity as IntArray (unsigned 0..255)
        val msg = IntArray(data.size + nParity) { i ->
            if (i < data.size) data[i].toInt() and 0xFF
            else parity[i - data.size].toInt() and 0xFF
        }

        // Calculate syndromes — if all zero, no errors
        val syndromes = IntArray(nParity) { i -> polyEval(msg, expTable[i]) }
        if (syndromes.all { it == 0 }) {
            return data  // No errors detected — return original data
        }

        // Berlekamp-Massey: find the error locator polynomial Lambda
        var lambda = intArrayOf(1)
        var bPoly = intArrayOf(1)
        var l = 0
        var m = 1
        var b = 1

        for (r in 0 until nParity) {
            var d = syndromes[r]
            for (j in 1..l) {
                if (lambda.size > j) d = d xor gfMul(lambda[j], syndromes[r - j])
            }
            if (d == 0) {
                m++
            } else {
                val t = lambda.copyOf()
                val factor = gfDiv(d, b)
                val shiftedB = IntArray(bPoly.size + m).also { arr ->
                    for (j in bPoly.indices) arr[j + m] = gfMul(bPoly[j], factor)
                }
                val newLambda = IntArray(maxOf(lambda.size, shiftedB.size))
                for (j in lambda.indices) newLambda[j] = newLambda[j] xor lambda[j]
                for (j in shiftedB.indices) newLambda[j] = newLambda[j] xor shiftedB[j]
                lambda = newLambda
                if (2 * l <= r) {
                    l = r + 1 - l
                    bPoly = t
                    b = d
                    m = 1
                } else {
                    m++
                }
            }
        }

        // Chien search: find error positions
        val errorPositions = (0 until msg.size).filter { i ->
            val rootInverse = expTable[255 - (msg.size - 1 - i)]
            polyEvalLowest(lambda, rootInverse) == 0
        }

        // Strip trailing zeros from Lambda to get true degree
        var deg = lambda.size - 1
        while (deg >= 0 && lambda[deg] == 0) deg--
        check(errorPositions.size == deg) {
            "Uncorrectable errors: root count (${errorPositions.size}) != locator degree ($deg)"
        }

        // Omega: error evaluator polynomial
        val omega = polyMul(syndromes, lambda).take(nParity).toIntArray()

        // Formal derivative of Lambda (odd-index coefficients only in GF(2))
        val lambdaDeriv = IntArray(lambda.size - 1) { i ->
            if ((i + 1) % 2 == 1) lambda[i + 1] else 0
        }

        // Forney algorithm: compute and apply error magnitudes
        for (pos in errorPositions) {
            val xi = expTable[msg.size - 1 - pos]
            val xiInverse = expTable[255 - (msg.size - 1 - pos)]
            val num = polyEvalLowest(omega, xiInverse)
            val den = polyEvalLowest(lambdaDeriv, xiInverse)
            check(den != 0) { "Uncorrectable errors: Forney denominator is zero at position $pos" }
            val errVal = gfDiv(num, den)
            msg[pos] = msg[pos] xor gfMul(errVal, xi)
        }

        // Final syndrome verification — ensure all syndromes are now zero
        for (i in 0 until nParity) {
            check(polyEval(msg, expTable[i]) == 0) {
                "Syndrome verification failed after correction at index $i"
            }
        }

        // Return corrected data bytes (drop parity from msg)
        return ByteArray(data.size) { msg[it].toByte() }
    }
}
