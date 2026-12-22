import { requireOptionalNativeModule } from "expo";

export interface UnzippedPicture {
  /** Path inside the zip. */
  path: string;
  /** Name of the unpacked file inside the target folder. */
  file: string;
}

interface PictureZipModule {
  unzip(
    zipUri: string,
    folderUri: string,
    maxPictures: number,
    maxPictureBytes: number,
  ): Promise<UnzippedPicture[]>;
}

const PictureZip = requireOptionalNativeModule<PictureZipModule>("PictureZip");

/**
 * Unpacks the JPG, PNG and WebP files of a zip, skipping pictures over
 * `maxPictureBytes`.
 *
 * @throws An error with code `ERR_ZIP_LIMIT` for a zip with more than
 * `maxPictures` pictures or 1 GB of them.
 */
export async function unzipPictures(
  zipUri: string,
  folderUri: string,
  maxPictures: number,
  maxPictureBytes: number,
): Promise<UnzippedPicture[]> {
  if (!PictureZip) throw new Error("PictureZip is not in this build");
  return PictureZip.unzip(zipUri, folderUri, maxPictures, maxPictureBytes);
}
