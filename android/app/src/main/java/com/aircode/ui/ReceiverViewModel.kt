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
import io.socket.client.IO
import io.socket.client.Socket
import io.socket.engineio.client.transports.WebSocket
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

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
 * ViewModel for coordinating CameraX scans, reassembling files, and transmitting ack feedback.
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
    private var sessionId = ""

    private var socket: Socket? = null

    /**
     * Triggered by QrImageAnalyzer when a packet is scanned.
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
                        sessionId = manifest.session

                        Log.d("AirCodeRx", "Manifest loaded: $fileName | Total Chunks: $totalChunksExpected")
                        initSocket(sessionId) // Start socket connection upon manifest discovery (D-09)
                        updateScanningState()
                    }
                } else {
                    // Data chunk (Index 1..total - 1)
                    if (!receivedChunksMap.containsKey(chunk.index)) {
                        receivedChunksMap[chunk.index] = chunk.payloadStr
                        Log.d("AirCodeRx", "Captured chunk ${chunk.index} / $totalChunksExpected")
                        updateScanningState()
                        
                        // Send feedback update over Socket.io room (D-04)
                        sendBitmapFeedback()

                        // Auto-trigger reassembly when all chunks are ready (D-03)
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
     * Start room socket connection.
     */
    private fun initSocket(sessId: String) {
        try {
            val opts = IO.Options().apply {
                transports = arrayOf(WebSocket.NAME)
            }
            socket = IO.socket("http://10.0.2.2:5000", opts).apply {
                on(Socket.EVENT_CONNECT) {
                    val joinData = JSONObject().put("room", sessId)
                    emit("join-room", joinData)
                    Log.d("AirCodeRx", "Socket connected, joined room: $sessId")
                    sendBitmapFeedback() // Emit initial scan stats
                }
                connect()
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    /**
     * Emits the list of missing chunk indexes to the room (D-04).
     */
    private fun sendBitmapFeedback() {
        val s = socket ?: return
        if (totalChunksExpected <= 1) return

        val missingList = mutableListOf<Int>()
        for (i in 1 until totalChunksExpected) {
            if (!receivedChunksMap.containsKey(i)) {
                missingList.add(i)
            }
        }

        try {
            val feedback = JSONObject().apply {
                put("room", sessionId)
                put("missing", JSONArray(missingList))
                put("total", totalChunksExpected)
            }
            s.emit("bitmap-update", feedback)
        } catch (e: Exception) {
            e.printStackTrace()
        }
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
                    // Emit completed status before close (D-05)
                    socket?.emit("transfer-completed", JSONObject().put("room", sessionId))
                    disconnectSocket()
                } else {
                    _uiState.value = ReceiverUiState.Error("Failed to write file to Downloads storage.")
                }
            } else {
                _uiState.value = ReceiverUiState.Error("Reassembly or SHA-256 integrity check failed.")
            }
        }
    }

    private fun disconnectSocket() {
        socket?.disconnect()
        socket = null
    }

    /**
     * Resets ViewModel state on back click or start over.
     */
    fun reset() {
        disconnectSocket()
        receivedChunksMap.clear()
        totalChunksExpected = 0
        isCompressed = false
        expectedHash = ""
        fileName = ""
        isFinished = false
        sessionId = ""
        _uiState.value = ReceiverUiState.Idle
    }
}
