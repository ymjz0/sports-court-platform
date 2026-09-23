const express = require("express");

const {
    createFacility,
    getFacilities,
    getFacilitiesMap,
    getFacilityById,
    updateFacility,
    approveFacility,
    deleteFacility
} = require("../controllers/facility.controller");
const {
    authenticate,
    authorizeRoles
} = require("../middleware/auth.middleware");

const router = express.Router();

router.get("/map", authenticate, authorizeRoles("admin"), getFacilitiesMap);
router.get("/", getFacilities);
router.get("/:id", getFacilityById);
router.post("/", authenticate, authorizeRoles("owner"), createFacility);
router.put("/:id", authenticate, authorizeRoles("owner"), updateFacility);
router.put(
    "/:id/approve",
    authenticate,
    authorizeRoles("admin"),
    approveFacility
);
router.delete("/:id", authenticate, authorizeRoles("admin"), deleteFacility);

module.exports = router;
