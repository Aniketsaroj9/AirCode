// Reed-Solomon Error Correction Code implementation over GF(256)
// Using primitive polynomial: x^8 + x^4 + x^3 + x^2 + 1 (decimal 285 / 0x11d)

const expTable = new Uint8Array(512);
const logTable = new Uint8Array(256);

// Initialize GF(256) log and exp tables
let temp = 1;
for (let i = 0; i < 255; i++) {
  expTable[i] = temp;
  logTable[temp] = i;
  temp <<= 1;
  if (temp & 0x100) {
    temp ^= 0x11d;
  }
}
for (let i = 255; i < 512; i++) {
  expTable[i] = expTable[i - 255];
}

// GF(256) multiplication
function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return expTable[logTable[a] + logTable[b]];
}

// GF(256) division
function gfDiv(a, b) {
  if (a === 0) return 0;
  if (b === 0) throw new Error("Division by zero in GF(256)");
  let diff = logTable[a] - logTable[b];
  if (diff < 0) diff += 255;
  return expTable[diff];
}

// GF(256) polynomial evaluation (highest-degree first)
function polyEval(poly, x) {
  let result = 0;
  for (let i = 0; i < poly.length; i++) {
    result = gfMul(result, x) ^ poly[i];
  }
  return result;
}

// GF(256) polynomial evaluation (lowest-degree first)
function polyEvalLowest(poly, x) {
  let result = 0;
  for (let i = poly.length - 1; i >= 0; i--) {
    result = gfMul(result, x) ^ poly[i];
  }
  return result;
}

// GF(256) polynomial multiplication
function polyMul(a, b) {
  const result = new Uint8Array(a.length + b.length - 1);
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      result[i + j] ^= gfMul(a[i], b[j]);
    }
  }
  return result;
}

// Generate the generator polynomial for a given number of parity symbols
function getGeneratorPolynomial(nParity) {
  let g = new Uint8Array([1]);
  for (let i = 0; i < nParity; i++) {
    // g = g * (x - alpha^i)
    const root = expTable[i];
    const term = new Uint8Array([1, root]);
    g = polyMul(g, term);
  }
  return g;
}

/**
 * Encodes payload bytes and returns the Reed-Solomon parity bytes.
 * @param {Uint8Array} data - The raw payload bytes.
 * @param {number} nParity - The number of parity bytes (default 8).
 * @returns {Uint8Array} The parity bytes.
 */
export function rsEncode(data, nParity = 8) {
  const gen = getGeneratorPolynomial(nParity);
  const rem = new Uint8Array(nParity);
  
  for (let i = 0; i < data.length; i++) {
    const feedback = data[i] ^ rem[0];
    // Shift remainder and subtract (XOR) feedback * generator
    for (let j = 0; j < nParity - 1; j++) {
      rem[j] = rem[j + 1] ^ gfMul(feedback, gen[j + 1]);
    }
    rem[nParity - 1] = gfMul(feedback, gen[nParity]);
  }
  return rem;
}

/**
 * Decodes the payload bytes, applying Reed-Solomon error correction using the parity bytes.
 * @param {Uint8Array} data - The raw payload bytes.
 * @param {Uint8Array} parity - The received parity bytes.
 * @returns {Uint8Array} The corrected payload bytes.
 * @throws {Error} If errors are uncorrectable.
 */
export function rsDecode(data, parity) {
  const nParity = parity.length;
  const msg = new Uint8Array(data.length + nParity);
  msg.set(data, 0);
  msg.set(parity, data.length);

  // Calculate syndromes
  const syndromes = new Uint8Array(nParity);
  let hasError = false;
  for (let i = 0; i < nParity; i++) {
    const val = polyEval(msg, expTable[i]);
    syndromes[i] = val;
    if (val !== 0) hasError = true;
  }

  if (!hasError) {
    return data; // No errors detected
  }

  // Berlekamp-Massey algorithm to find the error locator polynomial Lambda
  let Lambda = new Uint8Array([1]);
  let B = new Uint8Array([1]);
  let L = 0;
  let m = 1;
  let b = 1;

  for (let r = 0; r < nParity; r++) {
    let d = syndromes[r];
    for (let j = 1; j <= L; j++) {
      if (Lambda.length > j) {
        d ^= gfMul(Lambda[j], syndromes[r - j]);
      }
    }

    if (d === 0) {
      m++;
    } else {
      const T = Lambda.slice();
      const factor = gfDiv(d, b);
      
      const shiftedB = new Uint8Array(B.length + m);
      for (let j = 0; j < B.length; j++) {
        shiftedB[j + m] = gfMul(B[j], factor);
      }

      const newLambda = new Uint8Array(Math.max(Lambda.length, shiftedB.length));
      for (let j = 0; j < Lambda.length; j++) newLambda[j] ^= Lambda[j];
      for (let j = 0; j < shiftedB.length; j++) newLambda[j] ^= shiftedB[j];
      Lambda = newLambda;

      if (2 * L <= r) {
        L = r + 1 - L;
        B = T;
        b = d;
        m = 1;
      } else {
        m++;
      }
    }
  }

  // Find roots of Lambda (Chien search)
  const errorPositions = [];
  const nWords = msg.length;
  for (let i = 0; i < nWords; i++) {
    const rootInverse = expTable[255 - (nWords - 1 - i)];
    const val = polyEvalLowest(Lambda, rootInverse);
    if (val === 0) {
      errorPositions.push(i);
    }
  }

  // Strip trailing zeros from Lambda to find true degree
  let deg = Lambda.length - 1;
  while (deg >= 0 && Lambda[deg] === 0) deg--;

  if (errorPositions.length !== deg) {
    throw new Error("Uncorrectable errors: root count does not match locator polynomial degree");
  }

  // Calculate error evaluator polynomial Omega
  const Omega = polyMul(syndromes, Lambda).slice(0, nParity);

  // Formal derivative of Lambda
  const LambdaDerivative = new Uint8Array(Lambda.length - 1);
  for (let i = 1; i < Lambda.length; i++) {
    LambdaDerivative[i - 1] = (i % 2 === 1) ? Lambda[i] : 0;
  }

  // Forney algorithm for error magnitudes
  for (let j = 0; j < errorPositions.length; j++) {
    const pos = errorPositions[j];
    const xi = expTable[nWords - 1 - pos];
    const xiInverse = expTable[255 - (nWords - 1 - pos)];
    
    const num = polyEvalLowest(Omega, xiInverse);
    const den = polyEvalLowest(LambdaDerivative, xiInverse);
    
    if (den === 0) {
      throw new Error("Uncorrectable errors: Forney denominator is zero");
    }

    const errVal = gfDiv(num, den);
    // Correct byte
    msg[pos] ^= gfMul(errVal, xi);
  }

  // Final verification check of syndromes
  for (let i = 0; i < nParity; i++) {
    if (polyEval(msg, expTable[i]) !== 0) {
      throw new Error("Uncorrectable errors: Syndrome verification failed after correction");
    }
  }

  return msg.slice(0, data.length);
}
