import { createHmac, timingSafeEqual } from 'crypto';

/** Checks the `X-Donut-Signature` header (`sha256=<hex>`) against the raw body. */
export function isSignatureValid(
	rawBody: Buffer,
	header: string | undefined,
	secret: string,
): boolean {
	const hex = /^sha256=([\da-f]{64})$/i.exec(header ?? '')?.[1];
	if (!hex || !secret) return false;
	const expected = createHmac('sha256', secret).update(rawBody).digest();
	return timingSafeEqual(Buffer.from(hex, 'hex'), expected);
}
