from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    port: int = 7860
    ml_api_key: str = "dev-ml-api-key"
    clip_model_name: str = "clip-ViT-B-32"
    text_model_name: str = "all-MiniLM-L6-v2"
    category_labels: str = (
        "electronics,wallet,keys,id_card,bag,bottle,book,clothing,accessories,other"
    )
    blur_laplacian_threshold: float = 45.0
    min_image_width: int = 128
    min_image_height: int = 128
    log_level: str = "INFO"

    @property
    def label_list(self) -> list[str]:
        return [
            label.strip()
            for label in self.category_labels.split(",")
            if label.strip()
        ]


@lru_cache
def get_settings() -> Settings:
    return Settings()
