package ca.bc.gov.nrs.wfnews.api.rest.v1.resource;

import java.io.Serial;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

import ca.bc.gov.nrs.wfnews.api.model.v1.PlatformVersionPolicy;

@JsonIgnoreProperties(ignoreUnknown = true)
public class PlatformVersionPolicyResource implements PlatformVersionPolicy {
	@Serial
	private static final long serialVersionUID = 1L;

	private Integer latestBuild;
	private Integer minimumBuild;

	public PlatformVersionPolicyResource() {
	}

	public PlatformVersionPolicyResource(Integer latestBuild, Integer minimumBuild) {
		this.latestBuild = latestBuild;
		this.minimumBuild = minimumBuild;
	}

	@Override
	public Integer getLatestBuild() {
		return latestBuild;
	}

	@Override
	public void setLatestBuild(Integer latestBuild) {
		this.latestBuild = latestBuild;
	}

	@Override
	public Integer getMinimumBuild() {
		return minimumBuild;
	}

	@Override
	public void setMinimumBuild(Integer minimumBuild) {
		this.minimumBuild = minimumBuild;
	}
}
