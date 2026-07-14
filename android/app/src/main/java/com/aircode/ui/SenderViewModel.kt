package com.aircode.ui

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.aircode.core.FileTooLargeException
import com.aircode.core.FileIngester
import com.aircode.data.TransferSession
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * UI state for the Sender screen.
 * Sealed class exposes exactly 4 states — drives the Compose UI in Phase 5.
 */
sealed class SenderUiState {
    /** No file selected yet — initial state and after reset. */
    object Idle : SenderUiState()

    /** File picked, ingestion pipeline running on IO dispatcher. */
    object Processing : SenderUiState()

    /** Ingestion complete — chunks ready for QR animation (Phase 5). */
    data class Ready(val session: TransferSession) : SenderUiState()

    /** Pipeline failed — message is user-facing. */
    data class Error(val message: String) : SenderUiState()
}

/**
 * ViewModel for the Sender screen.
 *
 * Wires the Android file picker ActivityResult to the FileIngester pipeline.
 * Exposes [uiState] as StateFlow — UI collects this to drive Compose (Phase 5).
 *
 * Uses AndroidViewModel to access application ContentResolver for FileIngester.
 */
class SenderViewModel(application: Application) : AndroidViewModel(application) {

    private val fileIngester = FileIngester(application.contentResolver)

    private val _uiState = MutableStateFlow<SenderUiState>(SenderUiState.Idle)

    /**
     * UI-facing state flow. Collect in MainActivity (Phase 4 stub) or
     * Compose screen (Phase 5) to drive rendering.
     */
    val uiState: StateFlow<SenderUiState> = _uiState.asStateFlow()

    /**
     * Called when the user picks a file via ACTION_OPEN_DOCUMENT.
     * Launches the ingestion pipeline on IO dispatcher via [viewModelScope].
     *
     * @param uri         Content URI returned by the file picker
     * @param displayName Human-readable file name (from OpenableColumns.DISPLAY_NAME)
     */
    fun onFilePicked(uri: Uri, displayName: String) {
        _uiState.value = SenderUiState.Processing
        viewModelScope.launch {
            _uiState.value = try {
                val session = fileIngester.ingest(uri, displayName)
                SenderUiState.Ready(session)
            } catch (e: FileTooLargeException) {
                SenderUiState.Error(e.message ?: "File exceeds 500KB limit")
            } catch (e: Exception) {
                SenderUiState.Error("Failed to process file: ${e.localizedMessage ?: e.message}")
            }
        }
    }

    /**
     * Resets the ViewModel to Idle state.
     * Call when the user picks a different file or cancels the transfer.
     */
    fun reset() {
        _uiState.value = SenderUiState.Idle
    }
}
