// The piece a view of the lab shows at (wx, wy). Kalevanlinna's four are cut
// from the city, as wilds/world.js getPiece does, for a spot that says so
// (`city: true`); every other piece is generated. (Two older spots, `coast`
// and `harbour`, lie on the city's pieces without saying so: they show the
// land generated under the city, which the game never draws there.)
import { generatePiece } from '../../renderer/wilds/piece.js'
import { generateCityPiece } from '../../renderer/wilds/city/piece.js'
import { isCityPiece } from '../../renderer/wilds/city/geometry.js'

export const pieceAt = (seed, wx, wy, city = false) => (city && isCityPiece(wx, wy) ? generateCityPiece(seed, wx, wy) : generatePiece(seed, wx, wy))
export const pieceOfSpot = (seed, spot) => pieceAt(seed, spot.wx, spot.wy, !!spot.city)
