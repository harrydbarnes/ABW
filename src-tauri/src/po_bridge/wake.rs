use std::{
    hash::{DefaultHasher, Hash, Hasher},
    io,
    path::Path,
};
use windows_sys::Win32::{
    Foundation::{CloseHandle, HANDLE, WAIT_OBJECT_0, WAIT_TIMEOUT},
    System::Threading::{CreateEventW, SetEvent, WaitForSingleObject},
};

/// An auto-reset event scoped to this Windows session and bridge directory.
pub(super) struct Wake(HANDLE);

impl Wake {
    pub(super) fn open(root: &Path) -> io::Result<Self> {
        let mut hash = DefaultHasher::new();
        root.hash(&mut hash);
        let name: Vec<_> = format!("Local\\ABW.OpsToolshed.PO.{:016x}", hash.finish())
            .encode_utf16()
            .chain([0])
            .collect();
        let event = unsafe { CreateEventW(std::ptr::null(), 0, 0, name.as_ptr()) };
        if event.is_null() {
            Err(io::Error::last_os_error())
        } else {
            Ok(Self(event))
        }
    }

    pub(super) fn signal(&self) {
        unsafe { SetEvent(self.0) };
    }

    pub(super) fn wait(&self, milliseconds: u32) -> io::Result<bool> {
        match unsafe { WaitForSingleObject(self.0, milliseconds) } {
            WAIT_OBJECT_0 => Ok(true),
            WAIT_TIMEOUT => Ok(false),
            _ => Err(io::Error::last_os_error()),
        }
    }
}

impl Drop for Wake {
    fn drop(&mut self) {
        unsafe { CloseHandle(self.0) };
    }
}
