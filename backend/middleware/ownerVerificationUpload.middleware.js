const multer = require("multer");

const {
    REQUIRED_DOCUMENTS,
    SUPPORTING_FIELD,
    MAX_SUPPORTING_DOCUMENTS,
    getAcceptedTypes
} = require("../utils/ownerVerificationDocuments");

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: REQUIRED_DOCUMENTS.length + MAX_SUPPORTING_DOCUMENTS
    },
    fileFilter: (request, file, callback) => {
        const allowedTypes = getAcceptedTypes(file.fieldname);

        if (!allowedTypes || !allowedTypes.includes(file.mimetype)) {
            callback(
                new Error(
                    allowedTypes
                        ? "Unsupported file type. IDs and selfies must be JPG, PNG or WebP; the business permit and supporting documents must be PDF, JPG or PNG."
                        : "Unexpected file upload."
                )
            );
            return;
        }

        callback(null, true);
    }
});

const ownerVerificationUpload = (request, response, next) => {
    upload.fields([
        ...REQUIRED_DOCUMENTS.map(({ field }) => ({ name: field, maxCount: 1 })),
        { name: SUPPORTING_FIELD, maxCount: MAX_SUPPORTING_DOCUMENTS }
    ])(request, response, (error) => {
        if (!error) {
            next();
            return;
        }

        const isSizeError = error instanceof multer.MulterError &&
            error.code === "LIMIT_FILE_SIZE";

        response.status(400).json({
            success: false,
            message: isSizeError
                ? "Each document must be 5 MB or smaller."
                : error instanceof multer.MulterError
                    ? `Upload each required document once and at most ${MAX_SUPPORTING_DOCUMENTS} supporting documents.`
                    : error.message || "Unable to process uploaded documents."
        });
    });
};

module.exports = ownerVerificationUpload;
