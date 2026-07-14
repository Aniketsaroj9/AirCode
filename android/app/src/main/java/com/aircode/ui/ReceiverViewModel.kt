package com.aircode.ui

import android.app.Application
import android.net.Uri
import android.util.Base64
import android.util.Log
import androidx.compose.runtime.mutableStateMapOf
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.aircode.core.Chunker
import com.aircode.core.FileReassembler
import com.aircode.core.ManifestFrame
import com.aircode.core.StorageHelper
import com.google.gson.Gson
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * UI State representing the Receiver's status.
 */
sealed class ReceiverUiState {
    object Idle : ReceiverUiState()
    data class Scanning(
        val capturedCount: Int,
        val totalExpected: Int,
        val fileName: String
    ) : ReceiverUiState()
    object Reassembling : ReceiverUiState()
    data class Success(val fileName: String, val uri: Uri) : ReceiverUiState()
    data class Error(val message: String) : ReceiverUiState()
}

/**
 * ViewModel for coordinating CameraX scans and reassembling files.
 */
class ReceiverViewModel(application: Application) : AndroidViewModel(application) {

    private val gson = Gson()

    private val _uiState = MutableStateFlow<ReceiverUiState>(ReceiverUiState.Idle)
    val uiState: StateFlow<ReceiverUiState> = _uiState.asStateFlow()

    // Temporary storage for captured QR chunks
    val receivedChunksMap = mutableStateMapOf<Int, String>()
    private var totalChunksExpected = 0
    private var isCompressed = false
    private var expectedHash = ""
    private var fileName = ""
    private var isFinished = false

    /**
     * Triggered by QrImageAnalyzer when a packet is scanned.
     * Decodes headers, updates reassembly state maps, and auto-completes on last frame.
     */
    fun onChunkCaptured(rawQrText: String) {
        if (isFinished) return

        viewModelScope.launch {
            try {
                val chunk = Chunker.parseChunk(rawQrText)

                // Manifest Frame (Index 0)
                if (chunk.index == 0) {
                    if (totalChunksExpected == 0) {
                        val jsonStr = String(Base64.decode(chunk.payloadStr, Base64.NO_WRAP), Charsets.UTF_8)
                        val manifest = gson.fromJson(jsonStr, ManifestFrame::class.java)

                        totalChunksExpected = manifest.total
                        isCompressed = manifest.compressed
                        expectedHash = manifest.sha256
                        fileName = manifest.name

                        Log.d("AirCodeRx", "Manifest loaded: $fileName | Total Chunks: $totalChunksExpected")
                        updateScanningState()
                    }
                } else {
                    // Data chunk (Index 1..total - 1)
                    if (!receivedChunksMap.containsKey(chunk.index)) {
                        receivedChunksMap[chunk.index] = chunk.payloadStr
                        Log.d("AirCodeRx", "Captured chunk ${chunk.index} / $totalChunksExpected")
                        updateScanningState()

                        // Auto-trigger reassembly when all chunks are ready (D-03)
                        // Note: totalChunksExpected includes manifest (chunk 0), so data chunks count is total - 1
                        if (totalChunksExpected > 0 && receivedChunksMap.size == totalChunksExpected - 1) {
                            isFinished = true
                            reassembleAndSave()
                        }
                    }
                }
            } catch (e: Exception) {
                Log.e("AirCodeRx", "Chunk processing failure: ${e.message}")
            }
        }
    }

    private fun updateScanningState() {
        if (isFinished) return
        _uiState.value = ReceiverUiState.Scanning(
            capturedCount = receivedChunksMap.size,
            totalExpected = totalChunksExpected,
            fileName = fileName
        )
    }

    /**
     * Combines GZIP check, RS corrections, base64 merging, and MediaStore storage.
     */
    private fun reassembleAndSave() {
        _uiState.value = ReceiverUiState.Reassembling
        viewModelScope.launch {
            val resultBytes = withContext(Dispatchers.IO) {
                FileReassembler.reassemble(
                    chunks = receivedChunksMap,
                    totalChunks = totalChunksExpected,
                    isCompressed = isCompressed,
                    expectedHash = expectedHash
                )
            }

            if (resultBytes != null) {
                val savedUri = withContext(Dispatchers.IO) {
                    StorageHelper.saveFileToDownloads(getApplication(), fileName, resultBytes)
                }

                if (savedUri != null) {
                    _uiState.value = ReceiverUiState.Success(fileName, savedUri)
                } else {
                    _uiState.value = ReceiverUiState.Error("Failed to write file to Downloads storage.")
                }
            } else {
                _uiState.value = ReceiverUiState.Error("Reassembly or SHA-256 integrity check failed.")
            }
        }
    }

    /**
     * Resets ViewModel state on back click or start over.
     */
    fun reset() {
        receivedChunksMap.clear()
        totalChunksExpected = 0
        isCompressed = false
        expectedHash = ""
        fileName = ""
        isFinished = false
        _uiState.value = ReceiverUiState.Idle
    }
}
