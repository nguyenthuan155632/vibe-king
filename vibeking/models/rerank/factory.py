# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""Rerank client selection for the configured provider."""

from typing import Optional

from vibeking.models.rerank.base import RerankBase


class RerankClient:
    """Entry point that builds the rerank client for the configured provider."""

    @classmethod
    def from_config(cls, config) -> Optional[RerankBase]:
        """
        Create a rerank client from RerankConfig.

        Args:
            config: RerankConfig instance

        Returns:
            Rerank client instance or None if config is not available
        """
        if not config or not config.is_available():
            return None

        provider = config._effective_provider()

        if provider == "cohere":
            from vibeking.models.rerank.cohere_rerank import CohereRerankClient

            return CohereRerankClient.from_config(config)

        if provider == "litellm":
            from vibeking.models.rerank.litellm_rerank import LiteLLMRerankClient

            return LiteLLMRerankClient.from_config(config)

        if provider == "openai":
            from vibeking.models.rerank.openai_rerank import OpenAIRerankClient

            return OpenAIRerankClient.from_config(config)

        if provider == "jev":
            from vibeking.models.rerank.jev_rerank import JevRerankClient

            return JevRerankClient.from_config(config)

        return None
