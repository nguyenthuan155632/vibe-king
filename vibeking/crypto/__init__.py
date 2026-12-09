# Copyright (c) 2026 Beijing Volcano Engine Technology Co., Ltd.
# SPDX-License-Identifier: AGPL-3.0
"""
VibeKing Encryption Module

Provides multi-tenant encryption functionality, including:
- Envelope Encryption
- Multiple key providers (Local File, Vault, Volcengine KMS)
- API Key hashing storage (Argon2id)
"""

from vibeking.crypto.config import (
    bootstrap_encryption,
    validate_encryption_config,
)
from vibeking.crypto.encryptor import FileEncryptor
from vibeking.crypto.exceptions import (
    AuthenticationFailedError,
    CorruptedCiphertextError,
    EncryptionError,
    InvalidMagicError,
    KeyMismatchError,
)
from vibeking.crypto.providers import (
    LocalFileProvider,
    RootKeyProvider,
    VaultProvider,
    VolcengineKMSProvider,
    create_root_key_provider,
)

__all__ = [
    "RootKeyProvider",
    "LocalFileProvider",
    "VaultProvider",
    "VolcengineKMSProvider",
    "create_root_key_provider",
    "FileEncryptor",
    "validate_encryption_config",
    "bootstrap_encryption",
    "EncryptionError",
    "InvalidMagicError",
    "CorruptedCiphertextError",
    "AuthenticationFailedError",
    "KeyMismatchError",
]
