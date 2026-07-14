package com.aircode.ui

import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch

/**
 * Main entry point for Phase 4.
 *
 * Phase 4 stub: immediately launches the system file picker (ACTION_OPEN_DOCUMENT)
 * and displays transfer results as Toast messages. Full Compose UI will replace
 * this in Phase 5 (AND-GEN: ZXing QR animation display).
 *
 * File picker uses ACTION_OPEN_DOCUMENT with MIME type "*/*" — any file type
 * is accepted (consistent with CONTEXT.md D-02).
 */
class MainActivity : AppCompatActivity() {

    private val viewModel: SenderViewModel by viewModels()

    // Register file picker — called with ACTION_OPEN_DOCUMENT, MIME type */*
    private val pickFileLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri != null) {
            val displayName = getDisplayName(uri) ?: uri.lastPathSegment ?: "unknown_file"
            viewModel.onFilePicked(uri, displayName)
        }
        // If uri is null: user cancelled — stay in Idle state
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Observe ViewModel state and display results
        lifecycleScope.launch {
            viewModel.uiState.collect { state ->
                when (state) {
                    is SenderUiState.Idle -> {
                        // Nothing to show — picker will launch below
                    }
                    is SenderUiState.Processing -> {
                        Toast.makeText(
                            this@MainActivity,
                            "Processing file...",
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                    is SenderUiState.Ready -> {
                        val session = state.session
                        Toast.makeText(
                            this@MainActivity,
                            "✓ Ready: ${session.totalChunks} chunks | " +
                            "Session: ${session.sessionId.take(8)}... | " +
                            "Compressed: ${session.isCompressed}",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                    is SenderUiState.Error -> {
                        Toast.makeText(
                            this@MainActivity,
                            "Error: ${state.message}",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }
            }
        }

        // Launch file picker on startup for Phase 4 pipeline testing
        // Phase 5 will replace this with a Compose UI button
        pickFileLauncher.launch(arrayOf("*/*"))
    }

    /**
     * Resolves the human-readable display name for a content URI.
     * Uses ContentResolver query with OpenableColumns.DISPLAY_NAME.
     * Returns null if the name cannot be determined (e.g., for non-document URIs).
     */
    private fun getDisplayName(uri: Uri): String? {
        return contentResolver.query(
            uri,
            arrayOf(OpenableColumns.DISPLAY_NAME),
            null, null, null
        )?.use { cursor ->
            if (cursor.moveToFirst()) {
                cursor.getString(cursor.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME))
            } else null
        }
    }
}
