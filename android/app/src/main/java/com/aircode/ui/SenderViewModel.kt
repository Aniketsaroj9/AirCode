package com.aircode.ui

import android.app.Application
import android.net.Uri
import android.util.Log
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.aircode.core.FileTooLargeException
import com.aircode.core.FileIngester
import com.aircode.data.TransferSession
import io.socket.client.IO
import io.socket.client.Socket
import io.socket.engineio.client.transports.WebSocket
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import org.json.JSONObject

/**
 * UI state for the Sender screen.
 */
sealed class SenderUiState {
    object Idle : SenderUiState()
    object Processing : SenderUiState()
    data class Ready(val session: TransferSession) : SenderUiState()
    data class Error(val message: String) : SenderUiState()
}

/**
 * ViewModel for the Sender screen.
 * Handles file pickup, encoding pipeline, and Socket.io signaling feedback loops.
 */
class SenderViewModel(application: Application) : AndroidViewModel(application) {

    private val fileIngester = FileIngester(application.contentResolver)

    private val _uiState = MutableStateFlow<SenderUiState>(SenderUiState.Idle)
    val uiState: StateFlow<SenderUiState> = _uiState.asStateFlow()

    private var socket: Socket? = null

    // Adaptive loop delay state flow (D-06)
    val currentDelayMs = MutableStateFlow<Long>(666L) // Starts at 1.5 fps (666ms)

    // Subset loops of active chunk indices to animate (Phase 3 flow control fallback)
    val activeIndices = MutableStateFlow<List<Int>>(emptyList())

    /**
     * Called when the user picks a file via ACTION_OPEN_DOCUMENT.
     */
    fun onFilePicked(uri: Uri, displayName: String) {
        _uiState.value = SenderUiState.Processing
        viewModelScope.launch {
            try {
                val session = fileIngester.ingest(uri, displayName)
                _uiState.value = SenderUiState.Ready(session)
                initSocket(session) // Open feedback connection (D-09)
            } catch (e: FileTooLargeException) {
                _uiState.value = SenderUiState.Error(e.message ?: "File exceeds 500KB limit")
            } catch (e: Exception) {
                _uiState.value = SenderUiState.Error("Failed to process file: ${e.localizedMessage ?: e.message}")
            }
        }
    }

    /**
     * Open Socket.io channel, join room, and adjust timing rate based on loss feedback.
     */
    private fun initSocket(session: TransferSession) {
        try {
            val opts = IO.Options().apply {
                transports = arrayOf(WebSocket.NAME) // Low-latency WS
            }
            socket = IO.socket("http://10.0.2.2:5000", opts).apply {
                on(Socket.EVENT_CONNECT) {
                    val joinData = JSONObject().put("room", session.sessionId)
                    emit("join-room", joinData)
                    Log.d("AirCodeTx", "Socket connected, joined room: ${session.sessionId}")
                }
                
                // Process loss updates (D-04, D-07)
                on("bitmap-update") { args ->
                    val data = args.getOrNull(0) as? JSONObject
                    if (data != null) {
                        val missingJson = data.getJSONArray("missing")
                        val total = data.getInt("total")
                        val missingList = mutableListOf<Int>()
                        for (i in 0 until missingJson.length()) {
                            missingList.add(missingJson.getInt(i))
                        }

                        viewModelScope.launch(Dispatchers.Main) {
                            activeIndices.value = missingList
                            val lossFraction = missingList.size.toFloat() / total.toFloat()
                            
                            // Tuning algorithm triggers (D-07)
                            val oldDelay = currentDelayMs.value
                            if (lossFraction > 0.10f) {
                                currentDelayMs.value = (currentDelayMs.value * 1.3f).toLong().coerceAtMost(2000L)
                                Log.d("AirCodeTx", "High loss (${lossFraction * 100}%) detected. Delay: $oldDelay -> ${currentDelayMs.value} ms")
                            } else if (lossFraction < 0.02f) {
                                currentDelayMs.value = (currentDelayMs.value * 0.85f).toLong().coerceAtLeast(200L)
                                Log.d("AirCodeTx", "Low loss (${lossFraction * 100}%) detected. Delay: $oldDelay -> ${currentDelayMs.value} ms")
                            }
                        }
                    }
                }
                connect()
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
    }

    /**
     * Clean up signaling sockets.
     */
    fun reset() {
        socket?.let { s ->
            val completeData = JSONObject()
            val state = _uiState.value
            if (state is SenderUiState.Ready) {
                completeData.put("room", state.session.sessionId)
            }
            s.emit("transfer-completed", completeData)
            s.disconnect()
        }
        socket = null
        currentDelayMs.value = 666L
        activeIndices.value = emptyList()
        _uiState.value = SenderUiState.Idle
    }
}
