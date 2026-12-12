// iden3's native witness calculator and rapidsnark prover. The fake worklet
// never asks the app for a proof (it answers `post` and `vote` itself), so a
// call here means a test reached a path it did not mean to.
export const calculateWitness = () => Promise.reject(new Error('no native prover under Jest'))
export const groth16Prove = calculateWitness
