const c = require('bare-fs/constants')

exports.O_RDONLY = c.O_RDONLY
exports.O_RDWR = c.O_RDWR
exports.O_CREAT = c.O_CREAT
exports.O_TRUNC = c.O_TRUNC
// bare-fs leaves O_EXCL out. This is the value on Darwin, which iOS shares.
exports.O_EXCL = c.O_EXCL !== undefined ? c.O_EXCL : 0x800
