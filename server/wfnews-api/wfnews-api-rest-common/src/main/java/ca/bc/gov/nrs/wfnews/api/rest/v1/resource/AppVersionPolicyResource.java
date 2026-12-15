package ca.bc.gov.nrs.wfnews.api.rest.v1.resource;

import java.io.Serial;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import ca.bc.gov.nrs.wfnews.api.model.v1.AppVersionPolicy;

@JsonIgnoreProperties(ignoreUnknown = true)
public class AppVersionPolicyResource implements AppVersionPolicy {
	@Serial
	private static final long serialVersionUID = 1L;

	private PlatformVersionPolicyResource android;
	private PlatformVersionPolicyResource ios;

	public AppVersionPolicyResource() {
	}

	@Override
	public PlatformVersionPolicyResource getAndroid() {
		return android;
	}

	public void setAndroid(PlatformVersionPolicyResource android) {
		this.android = android;
	}

	@Override
	public PlatformVersionPolicyResource getIos() {
		return ios;
	}

	public void setIos(PlatformVersionPolicyResource ios) {
		this.ios = ios;
	}
}
