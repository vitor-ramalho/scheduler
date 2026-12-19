// Node >= 25 removed buffer.SlowBuffer, which buffer-equal-constant-time (jsonwebtoken dep) still reads.
const buffer = require('buffer');
if (!buffer.SlowBuffer) buffer.SlowBuffer = function SlowBuffer() {};
