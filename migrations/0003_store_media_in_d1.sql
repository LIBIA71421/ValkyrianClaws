ALTER TABLE media
  ADD COLUMN content_type TEXT NOT NULL DEFAULT 'image/jpeg';

ALTER TABLE media
  ADD COLUMN image_data BLOB;
