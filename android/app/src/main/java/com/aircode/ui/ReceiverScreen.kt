package com.aircode.ui

import android.Manifest
import android.content.pm.PackageManager
import android.util.Log
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import com.aircode.core.QrImageAnalyzer
import java.util.concurrent.Executors

/**
 * Receiver screen utilizing CameraX and ML Kit to scan incoming QRs.
 */
@Composable
fun ReceiverScreen(
    viewModel: ReceiverViewModel,
    onBackClick: () -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val uiState by viewModel.uiState.collectAsState()
    
    var isScanningActive by remember { mutableStateOf(false) }

    // Permission state
    var hasCameraPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        )
    }

    val launcher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
        onResult = { granted ->
            hasCameraPermission = granted
        }
    )

    LaunchedEffect(Unit) {
        if (!hasCameraPermission) {
            launcher.launch(Manifest.permission.CAMERA)
        }
    }

    val cameraExecutor = remember { Executors.newSingleThreadExecutor() }

    DisposableEffect(Unit) {
        onDispose {
            cameraExecutor.shutdown()
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(AirCodeBackground)
            .padding(16.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        // Top Header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = "<-",
                color = AirCodeCyan,
                fontSize = 24.sp,
                modifier = Modifier
                    .clickable { 
                        viewModel.reset()
                        onBackClick()
                    }
                    .padding(end = 16.dp)
            )
            Column {
                Text(
                    text = "Scanner Viewfinder",
                    color = Color.White,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "Point camera at sender animated QR code",
                    color = AirCodeTextSecondary,
                    fontSize = 12.sp
                )
            }
        }

        if (hasCameraPermission && uiState !is ReceiverUiState.Success && uiState !is ReceiverUiState.Error) {
            // Viewfinder box container (reduced height to fit screen bounds without scrolling)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(250.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .border(2.dp, AirCodeCyan, RoundedCornerShape(16.dp))
            ) {
                AndroidView(
                    factory = { ctx ->
                        val previewView = PreviewView(ctx)
                        var cameraControl: androidx.camera.core.CameraControl? = null

                        // Touch listener on viewfinder for tap-to-focus lock (D-02)
                        previewView.setOnTouchListener { _, event ->
                            if (event.action == android.view.MotionEvent.ACTION_DOWN) {
                                val factory = previewView.meteringPointFactory
                                val point = factory.createPoint(event.x, event.y)
                                val action = FocusMeteringAction.Builder(point, FocusMeteringAction.FLAG_AF)
                                    .setAutoCancelDuration(5, java.util.concurrent.TimeUnit.SECONDS)
                                    .build()
                                cameraControl?.startFocusAndMetering(action)
                                true
                            } else false
                        }

                        val cameraProviderFuture = ProcessCameraProvider.getInstance(ctx)
                        cameraProviderFuture.addListener({
                            val cameraProvider = cameraProviderFuture.get()

                            val preview = Preview.Builder().build().also {
                                it.setSurfaceProvider(previewView.surfaceProvider)
                            }

                            val imageAnalysis = ImageAnalysis.Builder()
                                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                                .build()

                             imageAnalysis.setAnalyzer(
                                cameraExecutor,
                                QrImageAnalyzer { rawQrText ->
                                    if (isScanningActive) {
                                        viewModel.onChunkCaptured(rawQrText)
                                    }
                                }
                            )

                            try {
                                cameraProvider.unbindAll()
                                val camera = cameraProvider.bindToLifecycle(
                                    lifecycleOwner,
                                    CameraSelector.DEFAULT_BACK_CAMERA,
                                    preview,
                                    imageAnalysis
                                )
                                cameraControl = camera.cameraControl
                            } catch (exc: Exception) {
                                Log.e("AirCodeRx", "Camera binding failed", exc)
                            }
                        }, ContextCompat.getMainExecutor(ctx))

                        previewView
                    },
                    modifier = Modifier.fillMaxSize()
                )

                // Overlay status text inside viewfinder box
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(16.dp),
                    contentAlignment = Alignment.BottomCenter
                ) {
                    Text(
                        text = if (isScanningActive) "Dynamic ROI Analysis Active" else "Scanner Standby",
                        color = if (isScanningActive) AirCodeCyan else Color.Gray,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier
                            .background(Color.Black.copy(alpha = 0.6f), RoundedCornerShape(4.dp))
                            .padding(horizontal = 6.dp, vertical = 2.dp)
                    )
                }
            }
        } else if (!hasCameraPermission) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(300.dp)
                    .background(AirCodeSurface, RoundedCornerShape(16.dp)),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = "Awaiting Camera Permission...",
                    color = Color.White,
                    fontSize = 16.sp
                )
            }
        } else {
            // Render non-viewfinder success or error states
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(300.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(AirCodeSurface),
                contentAlignment = Alignment.Center
            ) {
                when (val state = uiState) {
                    is ReceiverUiState.Reassembling -> {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            CircularProgressIndicator(color = AirCodeCyan)
                            Spacer(modifier = Modifier.height(16.dp))
                            Text(text = "Reassembling file bytes...", color = Color.White)
                        }
                    }
                    is ReceiverUiState.Success -> {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier.padding(16.dp)
                        ) {
                            Text(
                                text = "✓ Success",
                                color = Color.Green,
                                fontSize = 24.sp,
                                fontWeight = FontWeight.Bold
                            )
                            Spacer(modifier = Modifier.height(12.dp))
                            Text(
                                text = "Saved: ${state.fileName}",
                                color = Color.White,
                                fontSize = 16.sp,
                                textAlign = TextAlign.Center
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = "Path: Downloads directory",
                                color = AirCodeTextSecondary,
                                fontSize = 12.sp
                            )
                        }
                    }
                    is ReceiverUiState.Error -> {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            modifier = Modifier.padding(16.dp)
                        ) {
                            Text(
                                text = "Extraction Failed",
                                color = Color.Red,
                                fontSize = 20.sp,
                                fontWeight = FontWeight.Bold
                            )
                            Spacer(modifier = Modifier.height(12.dp))
                            Text(
                                text = state.message,
                                color = Color.White,
                                fontSize = 14.sp,
                                textAlign = TextAlign.Center
                            )
                        }
                    }
                    else -> {}
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        // Scanning Status HUD overlay card
        Card(
            modifier = Modifier
                .fillMaxWidth()
                .border(1.dp, AirCodeBorder, shape = RoundedCornerShape(12.dp)),
            colors = CardDefaults.cardColors(containerColor = AirCodeSurface),
            shape = RoundedCornerShape(12.dp)
        ) {
            Column(modifier = Modifier.padding(16.dp)) {
                Text(
                    text = "STATUS HUD",
                    color = AirCodeCyan,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(bottom = 8.dp)
                )

                val captured = viewModel.receivedChunksMap.size
                val total = when (val state = uiState) {
                    is ReceiverUiState.Scanning -> if (state.totalExpected > 0) "${state.totalExpected}" else "?"
                    else -> "?"
                }
                val filename = when (val state = uiState) {
                    is ReceiverUiState.Scanning -> state.fileName
                    else -> "Awaiting Manifest (Chunk 0)..."
                }

                Text(
                    text = "File Name: $filename",
                    color = Color.White,
                    fontSize = 14.sp
                )
                Text(
                    text = "Captured Chunks: $captured / $total",
                    color = Color.White,
                    fontSize = 14.sp
                )

                Spacer(modifier = Modifier.height(4.dp))

                // Scrollable Captured Chunk Logs (reduced height for viewport fit)
                Text(
                    text = "Scanned index logs:",
                    color = AirCodeTextSecondary,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold
                )
                Spacer(modifier = Modifier.height(2.dp))
                LazyColumn(modifier = Modifier.height(50.dp)) {
                    val list = viewModel.receivedChunksMap.keys.sorted()
                    items(list) { idx ->
                        Text(
                            text = " -> Chunk #$idx captured successfully",
                            color = Color.Green,
                            fontSize = 11.sp
                        )
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(12.dp))

        // Premium Sci-Fi Holographic Action Buttons
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically
        ) {
            val startGradient = if (isScanningActive) {
                Brush.horizontalGradient(listOf(Color(0xFFFF3366), Color(0xFF990022)))
            } else {
                Brush.horizontalGradient(listOf(Color(0xFF00F5FF), Color(0xFF0066FF)))
            }

            // Start / Pause Scanner Button
            Box(
                modifier = Modifier
                    .padding(horizontal = 6.dp)
                    .height(46.dp)
                    .width(160.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(startGradient)
                    .clickable { isScanningActive = !isScanningActive },
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = if (isScanningActive) "PAUSE SCANNER" else "START SCANNER",
                    color = if (isScanningActive) Color.White else Color.Black,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.sp
                )
            }

            // Reset Button
            Box(
                modifier = Modifier
                    .padding(horizontal = 6.dp)
                    .height(46.dp)
                    .width(100.dp)
                    .border(1.dp, AirCodeBorder, shape = RoundedCornerShape(12.dp))
                    .clip(RoundedCornerShape(12.dp))
                    .background(AirCodeSurface)
                    .clickable {
                        viewModel.reset()
                        isScanningActive = false
                    },
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = "RESET",
                    color = Color.White,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.sp
                )
            }
        }
    }
}
