import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { Binary } from 'mongodb';
import multer from 'multer';
import sharp from 'sharp';
import { col, COLLECTIONS } from '../config/db.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../common/asyncHandler.js';
import { ApiException } from '../common/errors.js';
import { sendOk } from '../common/response.js';
import { newId } from '../common/moneyMath.js';
import { requireTenantPermission } from '../security/tenantGuard.js';
export const mediaRouter = Router();
const ALLOWED_EXT = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
};
/**
 * Verifies real binary magic bytes so attackers cannot disguise SVG/HTML/EXE
 * as an image via Content-Type header spoofing.
 */
function detectImageType(buf) {
    if (buf.length < 12)
        return null;
    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
        return 'image/jpeg';
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
        buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a)
        return 'image/png';
    // GIF: GIF87a or GIF89a
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38)
        return 'image/gif';
    // WebP: RIFF....WEBP
    if (buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP')
        return 'image/webp';
    return null;
}
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});
mediaRouter.post('/menu-image', upload.single('file'), asyncHandler(async (req, res) => {
    const actor = await requireTenantPermission(req, 'menu.manage');
    const file = req.file;
    if (!file || !file.buffer || file.buffer.length === 0) {
        throw ApiException.badRequest('FILE_REQUIRED', 'Please attach an image file.');
    }
    const detectedMime = detectImageType(file.buffer);
    if (!detectedMime || !ALLOWED_EXT[detectedMime]) {
        throw ApiException.badRequest('INVALID_FILE_TYPE', 'Invalid image file. Only genuine JPEG, PNG, WebP, or GIF files are accepted.');
    }
    const purpose = String(req.query.purpose ?? '').toLowerCase();
    const maxDim = purpose === 'hero' ? 1600 : purpose === 'logo' ? 512 : 1000;
    const webpQuality = purpose === 'logo' ? 82 : 78;
    let outBuffer;
    let outMime = 'image/webp';
    let outExt = '.webp';
    try {
        outBuffer = await sharp(file.buffer)
            .rotate()
            .resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: webpQuality, effort: 5, smartSubsample: true })
            .toBuffer();
    }
    catch {
        // Fallback to verified original only if an edge-case image fails WebP transcoding
        outBuffer = file.buffer;
        outMime = detectedMime;
        outExt = ALLOWED_EXT[detectedMime];
    }
    const safeTenant = String(actor.tenantId || 'common').replace(/[^a-zA-Z0-9_-]/g, '');
    const tenantDir = path.join(env.uploadDir, safeTenant, 'menu');
    fs.mkdirSync(tenantDir, { recursive: true });
    const filename = `${newId()}${outExt}`;
    const targetPath = path.resolve(tenantDir, filename);
    if (!targetPath.startsWith(path.resolve(env.uploadDir))) {
        throw ApiException.badRequest('INVALID_PATH', 'Invalid upload destination.');
    }
    fs.writeFileSync(targetPath, outBuffer);
    const imageUrl = `/uploads/${safeTenant}/menu/${filename}`;
    await col(COLLECTIONS.mediaFiles).updateOne({ _id: imageUrl }, {
        $set: {
            tenantId: actor.tenantId,
            contentType: outMime,
            data: new Binary(outBuffer),
            updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
    }, { upsert: true });
    sendOk(res, { imageUrl }, req);
}));
//# sourceMappingURL=mediaRoutes.js.map