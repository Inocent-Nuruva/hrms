package com.hrms.employee

import android.content.ContentValues
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.app.DownloadManager
import android.Manifest
import android.net.Uri
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import org.json.JSONArray
import org.json.JSONObject

class PayslipDownloadsPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(PayslipDownloadsModule(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}

class PayslipDownloadsModule(private val context: ReactApplicationContext) :
  ReactContextBaseJavaModule(context) {
  override fun getName(): String = "PayslipDownloads"

  private val registry by lazy { context.getSharedPreferences("hrms_downloads", Context.MODE_PRIVATE) }

  private fun recordDownload(ownerKey: String, filename: String, uri: String) {
    synchronized(registry) {
      val entries = JSONArray(registry.getString("entries", "[]") ?: "[]")
      entries.put(JSONObject().apply {
        put("ownerKey", ownerKey)
        put("filename", filename)
        put("uri", uri)
        put("category", "Payroll")
        put("savedAt", System.currentTimeMillis())
      })
      registry.edit().putString("entries", entries.toString()).apply()
    }
  }

  @ReactMethod
  fun listDownloads(ownerKey: String, promise: Promise) {
    Thread {
      try {
        val result = Arguments.createArray()
        synchronized(registry) {
          val entries = JSONArray(registry.getString("entries", "[]") ?: "[]")
          for (index in entries.length() - 1 downTo 0) {
            val entry = entries.optJSONObject(index) ?: continue
            if (entry.optString("ownerKey") != ownerKey) continue
            val uriString = entry.optString("uri")
            val uri = Uri.parse(uriString)
            var filename = entry.optString("filename")
            val size = try {
              if (uri.scheme == "content") {
                context.contentResolver.query(
                  uri, arrayOf(MediaStore.Downloads.DISPLAY_NAME), null, null, null
                )?.use { cursor ->
                  if (cursor.moveToFirst()) filename = cursor.getString(0) ?: filename
                }
                context.contentResolver.openFileDescriptor(uri, "r")?.use { it.statSize } ?: -1L
              } else {
                File(uri.path ?: "").takeIf { it.isFile }?.length() ?: -1L
              }
            } catch (_: Exception) { -1L }
            if (size < 0L) continue
            result.pushMap(Arguments.createMap().apply {
              putString("uri", uriString)
              putString("filename", filename)
              putString("category", entry.optString("category", "Other"))
              putDouble("savedAt", entry.optLong("savedAt").toDouble())
              putDouble("size", size.toDouble())
            })
          }
        }
        promise.resolve(result)
      } catch (error: Exception) {
        promise.reject("DOWNLOAD_LIST_FAILED", error.message ?: "Could not load downloads.", error)
      }
    }.start()
  }

  @ReactMethod
  fun openDownload(uriString: String, ownerKey: String, promise: Promise) {
    try {
      val isOwned = synchronized(registry) {
        val entries = JSONArray(registry.getString("entries", "[]") ?: "[]")
        (0 until entries.length()).any { index ->
          val entry = entries.optJSONObject(index)
          entry?.optString("ownerKey") == ownerKey && entry.optString("uri") == uriString
        }
      }
      if (!isOwned || ownerKey.isBlank()) throw IOException("This download is unavailable for this account.")
      val uri = Uri.parse(uriString)
      if (uri.scheme == "content" && uri.authority != MediaStore.AUTHORITY) {
        throw IOException("This download cannot be opened here.")
      }
      val intent = if (uri.scheme == "content") {
        Intent(Intent.ACTION_VIEW).apply {
          setDataAndType(uri, "application/pdf")
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
      } else {
        Intent(DownloadManager.ACTION_VIEW_DOWNLOADS).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
      }
      context.startActivity(intent)
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("DOWNLOAD_OPEN_FAILED", error.message ?: "Could not open download.", error)
    }
  }

  private fun notifyDownloaded(filename: String, uri: Uri?) {
    if (Build.VERSION.SDK_INT >= 33 &&
      context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return

    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val channelId = "hrms-payslip-downloads"
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      manager.createNotificationChannel(NotificationChannel(
        channelId, "Payslip downloads", NotificationManager.IMPORTANCE_DEFAULT
      ))
    }
    val intent = if (uri != null) {
      Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(uri, "application/pdf")
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
      }
    } else {
      Intent(DownloadManager.ACTION_VIEW_DOWNLOADS).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
    }
    val requestCode = (uri?.toString() ?: filename).hashCode()
    val pendingIntent = PendingIntent.getActivity(
      context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(context, channelId)
    } else {
      @Suppress("DEPRECATION") Notification.Builder(context)
    }
    manager.notify(requestCode, builder
      .setSmallIcon(R.mipmap.ic_launcher)
      .setContentTitle("Payslip downloaded")
      .setContentText(filename)
      .setContentIntent(pendingIntent)
      .setAutoCancel(true)
      .setVisibility(Notification.VISIBILITY_PRIVATE)
      .build())
  }

  @ReactMethod
  fun savePdf(sourceUri: String, filename: String, ownerKey: String, promise: Promise) {
    Thread {
      try {
        if (ownerKey.isBlank()) throw IOException("Sign in to download this payslip.")
        val source = File(Uri.parse(sourceUri).path ?: throw IOException("Invalid payslip file."))
        if (!source.isFile || !source.canonicalPath.startsWith(context.cacheDir.canonicalPath + File.separator)) {
          throw IOException("Payslip file is unavailable.")
        }
        val baseName = filename.replace(Regex("[^A-Za-z0-9._-]"), "_").replace(Regex("(?i)\\.pdf$"), "")
        val safeName = (baseName.ifBlank { "payslip" }) + ".pdf"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          val resolver = context.contentResolver
          val values = ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, safeName)
            put(MediaStore.Downloads.MIME_TYPE, "application/pdf")
            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/HRMS")
            put(MediaStore.Downloads.IS_PENDING, 1)
          }
          val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
            ?: throw IOException("Could not create a Downloads entry.")
          try {
            val stream = resolver.openOutputStream(uri)
              ?: throw IOException("Could not open the Downloads entry.")
            stream.use { output -> source.inputStream().use { input -> input.copyTo(output) } }
            resolver.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
            val savedName = resolver.query(
              uri, arrayOf(MediaStore.Downloads.DISPLAY_NAME), null, null, null
            )?.use { cursor ->
              if (cursor.moveToFirst()) cursor.getString(0) else null
            } ?: safeName
            recordDownload(ownerKey, savedName, uri.toString())
            try { notifyDownloaded(savedName, uri) } catch (_: Exception) { /* The file remains saved. */ }
            promise.resolve(uri.toString())
          } catch (error: Exception) {
            resolver.delete(uri, null, null)
            throw error
          }
        } else {
          val directory = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "HRMS")
          if (!directory.isDirectory && !directory.mkdirs()) throw IOException("Could not create the Downloads folder.")
          var destination = File(directory, safeName)
          var suffix = 1
          while (destination.exists()) {
            destination = File(directory, "${baseName}-${suffix++}.pdf")
          }
          source.inputStream().use { input -> FileOutputStream(destination).use { output -> input.copyTo(output) } }
          MediaScannerConnection.scanFile(context, arrayOf(destination.absolutePath), arrayOf("application/pdf"), null)
          recordDownload(ownerKey, destination.name, Uri.fromFile(destination).toString())
          try { notifyDownloaded(destination.name, null) } catch (_: Exception) { /* The file remains saved. */ }
          promise.resolve(destination.absolutePath)
        }
      } catch (error: Exception) {
        promise.reject("PAYSLIP_SAVE_FAILED", error.message ?: "Could not save the payslip.", error)
      }
    }.start()
  }
}
