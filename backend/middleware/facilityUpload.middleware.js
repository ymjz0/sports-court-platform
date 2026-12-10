const multer = require("multer");

const acceptedMimeTypes = new Set([
    "application/pdf",
    "image/jpeg",
    "image/png",
    "image/webp"
]);

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 10 * 1024 * 1024, // 10 MB limit
        files: 1
    },
    fileFilter: (req, file, callback) => {
        if (!acceptedMimeTypes.has(file.mimetype)) {
            callback(
                new Error(
                    "Unsupported proof file format. Please upload a PDF, PNG, JPG, or WEBP document."
                )
            );
            return;
        }

        callback(null, true);
    }
});

const facilityProofUpload = (req, res, next) => {
    upload.single("proof_document")(req, res, (error) => {
        if (!error) {
            next();
            return;
        }

        const isSizeError =
            error instanceof multer.MulterError &&
            error.code === "LIMIT_FILE_SIZE";

        return res.status(400).json({
            success: false,
            message: isSizeError
                ? "The proof document must be 10 MB or smaller."
                : error.message || "Unable to process uploaded proof file."
        });
    });
};

module.exports = facilityProofUpload;
