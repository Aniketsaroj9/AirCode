package com.aircode.core

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import java.io.File

/**
 * Storage Utilities to save files to the device's Downloads directory.
 */
object StorageHelper {

    /**
     * Saves raw [fileBytes] to the system Downloads folder.
     * Automatically increments the file name to avoid collisions (e.g. "image (1).png").
     *
     * @param context   Android Context
     * @param fileName  Original file name
     * @param fileBytes Fully assembled and validated file contents
     * @return          Uri pointing to the saved file, or null on failure
     */
    fun saveFileToDownloads(context: Context, fileName: String, fileBytes: ByteArray): Uri? {
        val uniqueName = resolveUniqueFileName(context, fileName)
        val resolver = context.contentResolver

        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, uniqueName)
                put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                put(MediaStore.MediaColumns.IS_PENDING, 1) // File locked during write (D-05)
            }
            val downloadsUri = MediaStore.Downloads.EXTERNAL_CONTENT_URI
            val uri = resolver.insert(downloadsUri, values) ?: return null
            try {
                resolver.openOutputStream(uri)?.use { os ->
                    os.write(fileBytes)
                }
                // Release lock (D-05)
                values.clear()
                values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
                uri
            } catch (e: Exception) {
                resolver.delete(uri, null, null)
                e.printStackTrace()
                null
            }
        } else {
            // Fallback for pre-API 29 devices (Android 8.0/9.0)
            try {
                @Suppress("DEPRECATION")
                val downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                val file = File(downloadsDir, uniqueName)
                file.writeBytes(fileBytes)
                Uri.fromFile(file)
            } catch (e: Exception) {
                e.printStackTrace()
                null
            }
        }
    }

    /**
     * Resolves name collisions by appending incrementing indexes (D-06).
     */
    private fun resolveUniqueFileName(context: Context, originalName: String): String {
        var name = originalName
        val lastDot = originalName.lastIndexOf('.')
        val baseName = if (lastDot != -1) originalName.substring(0, lastDot) else originalName
        val extension = if (lastDot != -1) originalName.substring(lastDot) else ""

        val downloadsUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            MediaStore.Downloads.EXTERNAL_CONTENT_URI
        } else {
            MediaStore.Files.getContentUri("external")
        }

        var counter = 1
        while (fileExists(context, downloadsUri, name)) {
            name = "$baseName ($counter)$extension"
            counter++
        }
        return name
    }

    /**
     * Queries MediaStore database to verify file display name existence (D-06).
     */
    private fun fileExists(context: Context, uri: Uri, displayName: String): Boolean {
        val projection = arrayOf(MediaStore.MediaColumns.DISPLAY_NAME)
        val selection = "${MediaStore.MediaColumns.DISPLAY_NAME} = ?"
        val selectionArgs = arrayOf(displayName)
        return try {
            context.contentResolver.query(uri, projection, selection, selectionArgs, null)?.use { cursor ->
                cursor.count > 0
            } ?: false
        } catch (e: Exception) {
            false
        }
    }
}
