package expo.modules.picturezip

import android.net.Uri
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.InputStream
import java.util.zip.ZipFile

private val EXTENSIONS = setOf("jpg", "jpeg", "png", "webp")
private const val MAX_TOTAL_BYTES = 1024L * 1024 * 1024

class PictureZipModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PictureZip")

    AsyncFunction("unzip") { zip: Uri, folder: Uri, maxPictures: Int, maxPictureBytes: Int ->
      val target = File(folder.path!!).apply { mkdirs() }
      val pictures = mutableListOf<Map<String, String>>()
      var total = 0L
      ZipFile(File(zip.path!!)).use { archive ->
        for (entry in archive.entries()) {
          val extension = entry.name.substringAfterLast('.', "").lowercase()
          if (entry.isDirectory || extension !in EXTENSIONS) continue
          // Entry names never become file names, so "../" in one cannot leave the folder.
          val file = File(target, "${pictures.size}.$extension")
          val size = archive.getInputStream(entry).use { it.copyTo(file, maxPictureBytes) }
          total += size
          if (total > MAX_TOTAL_BYTES || pictures.size == maxPictures) {
            throw CodedException("ERR_ZIP_LIMIT", "Too many pictures", null)
          }
          if (size > maxPictureBytes) file.delete()
          else pictures.add(mapOf("path" to entry.name, "file" to file.name))
        }
      }
      pictures
    }
  }
}

// A zip header can state a wrong size, so the unpacked bytes are counted instead.
private fun InputStream.copyTo(file: File, maxBytes: Int): Long {
  var size = 0L
  file.outputStream().use { out ->
    val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
    while (size <= maxBytes) {
      val read = read(buffer)
      if (read < 0) break
      size += read
      out.write(buffer, 0, read)
    }
  }
  return size
}
