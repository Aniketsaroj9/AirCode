package com.aircode.ui

import android.graphics.Bitmap
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.aircode.core.QrGenerator
import com.aircode.data.TransferSession
import kotlinx.coroutines.delay

import androidx.compose.foundation.border

// Premium color theme definitions matching Web holographic terminal variables
val AirCodeBackground = Color(0xFF05070F)
val AirCodeSurface = Color(0xFF0C1020)
val AirCodeCyan = Color(0xFF00F5FF)
val AirCodeViolet = Color(0xFF7B2FFF)
val AirCodeTextSecondary = Color(0xFF4A5580)
val AirCodeGreen = Color(0xFF00FF88)
val AirCodeRed = Color(0xFFFF3366)
val AirCodeBorder = Color(0xFF1A2040)

/**
 * Main selection screen (Home Screen).
 */
@Composable
fun MainSelectionScreen(
    onSendClick: () -> Unit,
    onReceiveClick: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(AirCodeBackground)
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Text(
            text = "AirCode",
            color = AirCodeCyan,
            fontSize = 36.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(bottom = 48.dp)
        )

        Card(
            modifier = Modifier
                .fillMaxWidth()
                .height(140.dp)
                .border(1.dp, AirCodeViolet, shape = RoundedCornerShape(16.dp))
                .clickable { onSendClick() }
                .padding(bottom = 16.dp),
            colors = CardDefaults.cardColors(containerColor = AirCodeSurface),
            shape = RoundedCornerShape(16.dp)
        ) {
            Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = "Send File",
                        color = Color.White,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "Encode and transmit via animated QR",
                        color = AirCodeTextSecondary,
                        fontSize = 14.sp
                    )
                }
            }
        }

        Card(
            modifier = Modifier
                .fillMaxWidth()
                .height(140.dp)
                .border(1.dp, AirCodeCyan, shape = RoundedCornerShape(16.dp))
                .clickable { onReceiveClick() },
            colors = CardDefaults.cardColors(containerColor = AirCodeSurface),
            shape = RoundedCornerShape(16.dp)
        ) {
            Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = "Receive File",
                        color = Color.White,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "Scan QR sequence using camera",
                        color = AirCodeTextSecondary,
                        fontSize = 14.sp
                    )
                }
            }
        }
    }
}

/**
 * Sender screen animating QR codes from a TransferSession.
 */
@Composable
fun SenderScreen(
    viewModel: SenderViewModel,
    session: TransferSession,
    onBackClick: () -> Unit
) {
    val delayMs by viewModel.currentDelayMs.collectAsState()
    val subsetList by viewModel.activeIndices.collectAsState()

    var currentChunkIdx by remember { mutableStateOf(0) }
    var isPlaying by remember { mutableStateOf(false) }
    var transferDone by remember { mutableStateOf(false) }
    var subsetPointer by remember { mutableStateOf(0) }

    // Timing loop supporting adaptive delays and active subset loops (D-06, D-07)
    LaunchedEffect(isPlaying, currentChunkIdx, delayMs, subsetList) {
        if (isPlaying && !transferDone) {
            delay(delayMs)
            
            if (subsetList.isEmpty()) {
                // Default full loop
                if (currentChunkIdx < session.totalChunks - 1) {
                    currentChunkIdx++
                } else {
                    isPlaying = false
                    transferDone = true
                }
            } else {
                // Flow control subset loop
                if (subsetPointer < subsetList.size - 1) {
                    subsetPointer++
                    val nextIdx = subsetList.getOrNull(subsetPointer)
                    if (nextIdx != null && nextIdx < session.totalChunks) {
                        currentChunkIdx = nextIdx
                    }
                } else {
                    subsetPointer = 0
                    val nextIdx = subsetList.getOrNull(0)
                    if (nextIdx != null && nextIdx < session.totalChunks) {
                        currentChunkIdx = nextIdx
                    }
                }
            }
        }
    }

    // Cache generated QR bitmaps to prevent lag during loops
    val qrBitmaps = remember(session) { mutableMapOf<Int, Bitmap?>() }
    val currentPayload = session.chunks[currentChunkIdx]
    val currentQrBitmap = remember(currentChunkIdx) {
        qrBitmaps.getOrPut(currentChunkIdx) {
            QrGenerator.generateQrBitmap(currentPayload, 512)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(AirCodeBackground)
            .padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        // Top File Details Bar
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Start
        ) {
            Text(
                text = "<-",
                color = AirCodeCyan,
                fontSize = 24.sp,
                modifier = Modifier
                    .clickable { onBackClick() }
                    .padding(end = 16.dp)
            )
            Column {
                Text(
                    text = session.fileName,
                    color = Color.White,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold
                )
                
                val fpsStr = "%.1f".format(1000f / delayMs.toFloat())
                Text(
                    text = "${session.originalSizeBytes / 1024} KB | Chunks: ${session.totalChunks} | Speed: ${fpsStr} fps",
                    color = AirCodeTextSecondary,
                    fontSize = 12.sp
                )
            }
        }

        // QR Code Container Card (scaled up and centered)
        Card(
            modifier = Modifier
                .size(340.dp)
                .border(1.dp, AirCodeBorder, shape = RoundedCornerShape(24.dp))
                .clip(RoundedCornerShape(24.dp))
                .background(Color.Black),
            colors = CardDefaults.cardColors(containerColor = Color.Black)
        ) {
            Box(
                modifier = Modifier.fillMaxSize(),
                contentAlignment = Alignment.Center
            ) {
                if (transferDone) {
                    Text(
                        text = "Transfer Completed",
                        color = AirCodeCyan,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        textAlign = TextAlign.Center
                    )
                } else {
                    currentQrBitmap?.let { bitmap ->
                        Canvas(modifier = Modifier.fillMaxSize()) {
                            // Scale the QR code to occupy the center with 20px padding (D-05)
                            val pad = 24.dp.toPx()
                            val targetW = size.width - (pad * 2)
                            val targetH = size.height - (pad * 2)
                            drawImage(
                                image = bitmap.asImageBitmap(),
                                dstOffset = androidx.compose.ui.unit.IntOffset(pad.toInt(), pad.toInt()),
                                dstSize = androidx.compose.ui.unit.IntSize(targetW.toInt(), targetH.toInt())
                            )
                        }
                    } ?: Text(
                        text = "Generating QR...",
                        color = Color.Gray,
                        fontSize = 16.sp
                    )
                }
            }
        }

        // Controls and Progress Panel
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            // Linear Progress Bar
            val progress = if (session.totalChunks > 0) {
                (currentChunkIdx + 1).toFloat() / session.totalChunks.toFloat()
            } else 0f
            LinearProgressIndicator(
                progress = progress,
                modifier = Modifier
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(RoundedCornerShape(3.dp)),
                color = AirCodeViolet,
                trackColor = AirCodeSurface
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = "Chunk ${currentChunkIdx + 1} / ${session.totalChunks}",
                color = Color.White,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold
            )

            Spacer(modifier = Modifier.height(24.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
            ) {
                // Start / Pause (Violet Accent)
                Button(
                    onClick = {
                        if (transferDone) {
                            currentChunkIdx = 0
                            transferDone = false
                        }
                        isPlaying = !isPlaying
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = AirCodeViolet),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.padding(horizontal = 6.dp)
                ) {
                    Text(
                        text = if (isPlaying) "Pause" else "Start",
                        color = Color.White,
                        fontWeight = FontWeight.Bold
                    )
                }

                // Restart (Resets sequence to 0)
                Button(
                    onClick = {
                        currentChunkIdx = 0
                        subsetPointer = 0
                        transferDone = false
                        isPlaying = false
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = AirCodeSurface),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .padding(horizontal = 6.dp)
                        .border(1.dp, AirCodeBorder, shape = RoundedCornerShape(12.dp))
                ) {
                    Text(text = "Restart", color = Color.White)
                }

                // Stop (Resets and pauses)
                Button(
                    onClick = {
                        isPlaying = false
                        currentChunkIdx = 0
                        transferDone = false
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = AirCodeSurface),
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier
                        .padding(horizontal = 6.dp)
                        .border(1.dp, AirCodeBorder, shape = RoundedCornerShape(12.dp))
                ) {
                    Text(text = "Stop", color = Color.White)
                }
            }
        }
    }
}
