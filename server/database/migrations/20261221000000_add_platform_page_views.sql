-- +goose Up
CREATE TABLE IF NOT EXISTS platform_page_views (
  view_date DATE NOT NULL DEFAULT CURRENT_DATE,
  page TEXT NOT NULL,
  views BIGINT NOT NULL DEFAULT 0 CHECK (views >= 0),
  PRIMARY KEY (view_date, page)
);

-- +goose Down
DROP TABLE IF EXISTS platform_page_views;
