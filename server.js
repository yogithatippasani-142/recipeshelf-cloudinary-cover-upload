import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import upload from "./config/upload.js";
import cloudinary from "./config/cloudinary.js";

const app = express();
const port = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

const recipes = [
  {
    id: "r1",
    title: "Roasted Tomato Pasta",
    coverUrl: null,
    coverPublicId: null,
  },
  {
    id: "r2",
    title: "Lemon Rice Bowl",
    coverUrl: null,
    coverPublicId: null,
  },
];

app.get("/health", (req, res) => {
  res.json({ status: "ok", app: "RecipeShelf" });
});

app.get("/api/recipes", (req, res) => {
  res.json({ recipes });
});

app.get("/api/recipes/:recipeId", (req, res) => {
  const recipe = recipes.find((item) => item.id === req.params.recipeId);

  if (!recipe) {
    return res.status(404).json({ message: "Recipe not found" });
  }

  return res.json({ recipe });
});

// Check that the recipe exists before processing the upload.
app.post(
  "/api/recipes/:recipeId/cover",
  (req, res, next) => {
    const recipe = recipes.find((item) => item.id === req.params.recipeId);

    if (!recipe) {
      return res.status(404).json({ message: "Recipe not found" });
    }

    req.recipe = recipe;
    next();
  },
  upload.single("cover"),
  async (req, res, next) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: "Cover image is required" });
      }

      const recipe = req.recipe;
      const oldPublicId = recipe.coverPublicId;

      // Upload the image buffer to Cloudinary.
      const uploadResult = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: "recipeshelf/covers",
            resource_type: "image",
          },
          (error, result) => {
            if (error) {
              reject(error);
            } else {
              resolve(result);
            }
          }
        );

        stream.end(req.file.buffer);
      });

      // Save the new cover details first.
      recipe.coverUrl = uploadResult.secure_url;
      recipe.coverPublicId = uploadResult.public_id;

      // Delete the old cover only after the new cover is saved.
      if (oldPublicId && oldPublicId !== uploadResult.public_id) {
        try {
          await cloudinary.uploader.destroy(oldPublicId, {
            resource_type: "image",
          });
        } catch (deleteError) {
          console.error("Old cover deletion failed:", deleteError);
        }
      }

      return res.status(201).json({
        recipeId: recipe.id,
        coverUrl: recipe.coverUrl,
      });
    } catch (error) {
      next(error);
    }
  }
);

// Centralized error handling.
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ message: "Cover image is too large" });
    }

    return res.status(400).json({ message: error.message });
  }

  if (error.message === "Only JPG and PNG images are allowed") {
    return res.status(400).json({ message: error.message });
  }

  console.error("Server error:", error);

  return res.status(502).json({
    message: "Image upload service failed",
  });
});

app.listen(port, () => {
  console.log(`RecipeShelf API running on http://localhost:${port}`);
});