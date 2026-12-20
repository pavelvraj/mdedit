use std::{env, fs, path::PathBuf};

// Rasterize the shapes in assets/mdedit.svg at multiple resolutions for Windows.
fn polygon(x: f64, y: f64, points: &[(f64, f64)]) -> bool {
    let mut inside = false;
    let mut j = points.len() - 1;
    for i in 0..points.len() {
        let (xi, yi) = points[i];
        let (xj, yj) = points[j];
        if (yi > y) != (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi {
            inside = !inside;
        }
        j = i;
    }
    inside
}

fn rounded(x: f64, y: f64, l: f64, t: f64, r: f64, b: f64, radius: f64) -> bool {
    if x < l || x >= r || y < t || y >= b {
        return false;
    }
    let cx = x.clamp(l + radius, r - radius);
    let cy = y.clamp(t + radius, b - radius);
    (x - cx).powi(2) + (y - cy).powi(2) <= radius * radius
}

fn pixel(x: f64, y: f64) -> [u8; 4] {
    if !rounded(x, y, 2., 2., 62., 62., 14.) {
        return [0, 0, 0, 0];
    }
    let mut color = [30, 48, 82, 255];
    if rounded(x, y, 15., 12., 51., 56., 3.) {
        color = [15, 30, 54, 255];
    }
    if rounded(x, y, 14., 10., 50., 54., 3.) && (x <= 39. || y >= x - 29.) {
        let k = ((y - 10.) / 44.).clamp(0., 1.);
        color = [(255. - 58. * k) as u8, (255. - 36. * k) as u8, 255, 255];
    }
    if polygon(x, y, &[(39., 10.), (39., 21.), (50., 21.)]) {
        color = [134, 173, 241, 255];
    }
    if polygon(
        x,
        y,
        &[
            (20., 39.),
            (20., 26.),
            (23., 26.),
            (28., 32.),
            (33., 26.),
            (36., 26.),
            (36., 39.),
            (32., 39.),
            (32., 32.),
            (28., 37.),
            (24., 32.),
            (24., 39.),
        ],
    ) {
        color = [35, 70, 124, 255];
    }
    if polygon(
        x,
        y,
        &[
            (41., 27.),
            (45., 27.),
            (45., 35.),
            (48., 35.),
            (43., 41.),
            (38., 35.),
            (41., 35.),
        ],
    ) {
        color = [22, 134, 127, 255];
    }
    if (21. ..43.).contains(&x) && (45. ..48.).contains(&y) {
        color = [119, 153, 203, 255];
    }
    color
}

fn raster(size: usize) -> Vec<u8> {
    let mut rgba = Vec::with_capacity(size * size * 4);
    for y in 0..size {
        for x in 0..size {
            let mut sum = [0u32; 4];
            for sy in 0..4 {
                for sx in 0..4 {
                    let p = pixel(
                        (x as f64 + (sx as f64 + 0.5) / 4.) * 64. / size as f64,
                        (y as f64 + (sy as f64 + 0.5) / 4.) * 64. / size as f64,
                    );
                    for i in 0..4 {
                        sum[i] += p[i] as u32;
                    }
                }
            }
            // Transparent samples do not contribute to the RGB average.
            let count = sum[3] / 255;
            for channel in sum.iter().take(3) {
                rgba.push(if count == 0 {
                    0
                } else {
                    (channel / count) as u8
                });
            }
            rgba.push((sum[3] / 16) as u8);
        }
    }
    rgba
}

fn icon() -> Vec<u8> {
    let sizes = [16usize, 32, 48, 256];
    let mut images = vec![];
    for size in sizes {
        let rgba = raster(size);
        let mut dib = vec![];
        for n in [40u32, size as u32, (size * 2) as u32] {
            dib.extend(n.to_le_bytes());
        }
        dib.extend(1u16.to_le_bytes());
        dib.extend(32u16.to_le_bytes());
        for _ in 0..6 {
            dib.extend(0u32.to_le_bytes());
        }
        for y in (0..size).rev() {
            for x in 0..size {
                let i = (y * size + x) * 4;
                dib.extend([rgba[i + 2], rgba[i + 1], rgba[i], rgba[i + 3]]);
            }
        }
        let mask_stride = size.div_ceil(32) * 4;
        for y in (0..size).rev() {
            let mut row = vec![0u8; mask_stride];
            for x in 0..size {
                if rgba[(y * size + x) * 4 + 3] == 0 {
                    row[x / 8] |= 0x80 >> (x % 8);
                }
            }
            dib.extend(row);
        }
        images.push(dib);
    }
    let mut ico = vec![0, 0, 1, 0, 4, 0];
    let mut offset = 6 + 16 * sizes.len();
    for (size, image) in sizes.iter().zip(&images) {
        ico.extend([*size as u8, *size as u8, 0, 0]);
        ico.extend(1u16.to_le_bytes());
        ico.extend(32u16.to_le_bytes());
        ico.extend((image.len() as u32).to_le_bytes());
        ico.extend((offset as u32).to_le_bytes());
        offset += image.len();
    }
    for image in images {
        ico.extend(image);
    }
    ico
}

fn main() {
    println!("cargo:rerun-if-changed=assets/mdedit.svg");
    println!("cargo:rerun-if-changed=build.rs");
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let ico = out.join("mdedit.ico");
    fs::write(&ico, icon()).unwrap();
    fs::write(out.join("icon.rgba"), raster(64)).unwrap();
    #[cfg(windows)]
    winresource::WindowsResource::new()
        .set_icon(ico.to_str().unwrap())
        .set("FileDescription", "MDedit Markdown Editor")
        .set("ProductName", "MDedit")
        .set("LegalCopyright", "Copyright (c) 2026 Pavel Vraj")
        .compile()
        .expect("Windows resource compilation failed");
}
