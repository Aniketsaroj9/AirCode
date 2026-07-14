package com.aircode.ui

import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch

/**
 * Screen identifiers for routing.
 */
enum class Screen {
    Home,
    Sender,
    Receiver
}

/**
 * MainActivity using Compose to route between screens.
 */
class MainActivity : ComponentActivity() {

    private val viewModel: SenderViewModel by viewModels()
    private val receiverViewModel: ReceiverViewModel by viewModels()

    // Screen state
    private var currentScreen = mutableStateOf(Screen.Home)

    // Register file picker intent launcher
    private val pickFileLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri: Uri? ->
        if (uri != null) {
            val displayName = getDisplayName(uri) ?: uri.lastPathSegment ?: "unknown_file"
            viewModel.onFilePicked(uri, displayName)
            currentScreen.value = Screen.Sender
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Observe ViewModel state and show error/processing toasts
        lifecycleScope.launch {
            viewModel.uiState.collect { state ->
                when (state) {
                    is SenderUiState.Processing -> {
                        Toast.makeText(this@MainActivity, "Processing file...", Toast.LENGTH_SHORT).show()
                    }
                    is SenderUiState.Error -> {
                        Toast.makeText(this@MainActivity, "Error: ${state.message}", Toast.LENGTH_LONG).show()
                        currentScreen.value = Screen.Home
                    }
                    else -> {}
                }
            }
        }

        setContent {
            val uiState by viewModel.uiState.collectAsState()
            val activeScreen = currentScreen.value

            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(AirCodeBackground)
            ) {
                when (activeScreen) {
                    Screen.Home -> {
                        MainSelectionScreen(
                            onSendClick = {
                                pickFileLauncher.launch(arrayOf("*/*"))
                            },
                            onReceiveClick = {
                                currentScreen.value = Screen.Receiver
                            }
                        )
                    }
                    Screen.Sender -> {
                        when (val state = uiState) {
                            is SenderUiState.Ready -> {
                                SenderScreen(
                                    viewModel = viewModel,
                                    session = state.session,
                                    onBackClick = {
                                        viewModel.reset()
                                        currentScreen.value = Screen.Home
                                    }
                                )
                            }
                            else -> {
                                Box(
                                    modifier = Modifier.fillMaxSize(),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(text = "Preparing session...", color = Color.White)
                                }
                            }
                        }
                    }
                    Screen.Receiver -> {
                        ReceiverScreen(
                            viewModel = receiverViewModel,
                            onBackClick = {
                                currentScreen.value = Screen.Home
                            }
                        )
                    }
                }
            }
        }
    }

    /**
     * Resolves display name from content Uri.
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
