// Image reading, resizing and JPEG writing for the texture scripts, done with
// Windows' built-in imaging library so the project needs no dependencies.
import { execFileSync } from 'node:child_process';

const quote = (s) => `'${s.replaceAll("'", "''")}'`;

function powershell(lines) {
  const script = ["$ErrorActionPreference = 'Stop'", 'Add-Type -AssemblyName System.Drawing', ...lines].join('; ');
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { stdio: 'inherit' });
}

/** Resizes any image Windows can read into a 24-bit BMP of the given size. */
export function resizeToBmp(sourcePath, bmpPath, width, height) {
  powershell([
    `$source = [System.Drawing.Image]::FromFile(${quote(sourcePath)})`,
    `$target = New-Object System.Drawing.Bitmap ${width}, ${height}, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)`,
    '$graphics = [System.Drawing.Graphics]::FromImage($target)',
    "$graphics.InterpolationMode = 'HighQualityBicubic'",
    // Without this the resampling fades the outermost pixels toward black.
    '$edges = New-Object System.Drawing.Imaging.ImageAttributes',
    '$edges.SetWrapMode([System.Drawing.Drawing2D.WrapMode]::TileFlipXY)',
    `$area = New-Object System.Drawing.Rectangle 0, 0, ${width}, ${height}`,
    "$graphics.DrawImage($source, $area, 0, 0, $source.Width, $source.Height, 'Pixel', $edges)",
    `$target.Save(${quote(bmpPath)}, [System.Drawing.Imaging.ImageFormat]::Bmp)`,
    '$graphics.Dispose(); $target.Dispose(); $source.Dispose()',
  ]);
}

export function encodeJpeg(bmpPath, jpegPath, quality = 90) {
  powershell([
    `$image = [System.Drawing.Image]::FromFile(${quote(bmpPath)})`,
    "$codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }",
    '$options = New-Object System.Drawing.Imaging.EncoderParameters 1',
    `$options.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]${quality})`,
    `$image.Save(${quote(jpegPath)}, $codec, $options)`,
    '$image.Dispose()',
  ]);
}
