package com.aircode.core

import android.content.Context
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Instrumented test verifying MediaStore and file saving collision policies under actual Android Context.
 */
@RunWith(AndroidJUnit4::class)
class StorageHelperTest {

    private val context: Context
        get() = InstrumentationRegistry.getInstrumentation().targetContext

    @Test
    fun testSaveFileToDownloads_successAndCollisionIncrement() {
        val originalName = "aircode_test_save.txt"
        val testBytes = "AirCode Storage integration test byte contents.".toByteArray()

        // 1. First save: should write name as is
        val firstUri = StorageHelper.saveFileToDownloads(context, originalName, testBytes)
        assertNotNull("First Uri should not be null", firstUri)

        // 2. Second save: should trigger collision increment policy and save as "aircode_test_save (1).txt"
        val secondUri = StorageHelper.saveFileToDownloads(context, originalName, testBytes)
        assertNotNull("Second Uri (collision) should not be null", secondUri)
        assertNotEquals("Uris should be distinct for different increments", firstUri, secondUri)

        // Clean up the created files using content resolver
        try {
            firstUri?.let { context.contentResolver.delete(it, null, null) }
            secondUri?.let { context.contentResolver.delete(it, null, null) }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }
}
